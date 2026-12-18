const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const { philippineToday } = require('./contractSeparationJob');
const { sendNotificationEmail } = require('./notificationEmail');
const crypto = require('crypto');

const log = createLogger('birthday');
const AUTOMATIC_ACTOR = 'System (automatic)';
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

// Detail line for one birthday email item: the position, plus the place of
// assignment for official staff. COS/JO personnel have no place of assignment
// yet, so their item shows the position only.
function formatBirthdayDetail(person) {
  const position = String(person.position ?? '').trim();
  const place = person.employment_type === 'Official'
    ? String(person.place ?? '').trim()
    : '';
  return [
    position,
    place ? `Place of Assignment: ${place}` : '',
  ].filter(Boolean).join(' · ');
}

async function getTodaysBirthdays(db = pool, now = new Date()) {
  const today = philippineToday(now);
  const [year, month, day] = today.split('-');
  const [rows] = await db.query(
    `
    SELECT 
      p.personnel_id,
      CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
      p.sex,
      p.date_of_birth,
      p.employment_type,
      CASE
        WHEN p.employment_type = 'Official'
          THEN COALESCE(NULLIF(sr.designation, ''), NULLIF(pos.position_title, ''))
        ELSE NULLIF(cinf.position, '')
      END AS position,
      CASE
        WHEN p.employment_type = 'Official'
          THEN COALESCE(NULLIF(sr.station_name, ''), NULLIF(pa.place_name, ''))
        ELSE NULL
      END AS place
    FROM personnel p
    LEFT JOIN official_employment oe
      ON oe.personnel_id = p.personnel_id AND p.employment_type = 'Official'
    LEFT JOIN plantilla_information pl ON pl.plantilla_id = oe.plantilla_id
    LEFT JOIN positions pos ON pos.position_id = pl.position_id
    LEFT JOIN place_assignment pa ON pa.place_assignment_id = pl.place_assignment_id
    LEFT JOIN service_record sr ON sr.official_employment_id = oe.official_employment_id
      AND sr.service_record_id = COALESCE(
        (
          SELECT service_record_id
          FROM service_record
          WHERE official_employment_id = oe.official_employment_id
            AND voided_at IS NULL
            AND date_from <= CURDATE()
            AND (date_to IS NULL OR date_to >= CURDATE())
          ORDER BY (date_to IS NULL) DESC, date_from DESC, service_record_id DESC
          LIMIT 1
        ),
        (
          SELECT service_record_id
          FROM service_record
          WHERE official_employment_id = oe.official_employment_id
            AND voided_at IS NULL
            AND date_from <= CURDATE()
          ORDER BY date_from DESC, service_record_id DESC
          LIMIT 1
        )
      )
    LEFT JOIN contract_employment ce
      ON ce.personnel_id = p.personnel_id AND p.employment_type = 'Contract'
    LEFT JOIN contract_information cinf ON cinf.contract_information_id = ce.contract_information_id
    WHERE p.deleted_at IS NULL 
      AND p.archived_at IS NULL 
      AND p.trashed_at IS NULL
      AND p.date_of_birth IS NOT NULL
      AND MONTH(p.date_of_birth) = ?
      AND DAY(p.date_of_birth) = ?
    ORDER BY p.personnel_id
  `,
    [Number(month), Number(day)]
  );
  return rows;
}

async function processBirthdayReminders({ db = pool, logger = log, now = new Date(), mailer = null } = {}) {
  const executionId = `birthday_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const today = philippineToday(now);
  const summary = {
    today,
    scanned: 0,
    notified: 0,
    skipped: 0,
    failed: 0,
    // Stays 0 when today's birthdays were already announced by an earlier
    // sweep (duplicate) — the reason no email is sent.
    emailed: 0,
    executionId,
  };

  try {
    await recordMaintenanceExecution({
      executionId,
      jobType: 'birthday_reminders',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_birthday_execution_start_failed', { error: formatError(err) });
  }

  try {
    const birthdays = await getTodaysBirthdays(db, now);
    summary.scanned = birthdays.length;

    if (birthdays.length === 0) {
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'birthday_reminders',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary,
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_birthday_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    for (const person of birthdays) {
      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'birthday_reminder_generated',
          personnelId: person.personnel_id,
          relatedRecordId: person.personnel_id?.toString(),
          relatedRecordType: 'personnel',
          reason: `Birthday on ${person.date_of_birth}`,
          success: true,
          db,
        });
      } catch (detailErr) {
        logger.error('record_birthday_detail_failed', { error: formatError(detailErr) });
      }
    }

    let notified = 0;
    const delivered = [];
    for (const person of birthdays) {
      try {
        const possessivePronoun = person.sex === 'Male'
          ? 'his'
          : person.sex === 'Female'
            ? 'her'
            : 'their';
        const notification = await createNotification({
          type: NOTIFICATION_TYPES.BIRTHDAY,
          category: 'reminder',
          title: "Today's Birthday",
          description: `${person.full_name} is celebrating ${possessivePronoun} birthday today.`,
          message: JSON.stringify({
            count: 1,
            personnel: [{ personnel_id: person.personnel_id, full_name: person.full_name }]
          }),
          icon: 'Cake',
          relatedPersonnelId: person.personnel_id,
          relatedRecordType: 'personnel',
          relatedRecordId: String(person.personnel_id),
          reason: 'Daily birthday check',
          dedupKey: `${NOTIFICATION_TYPES.BIRTHDAY}:${today}:${person.personnel_id}`,
          db,
        });
        notified += 1;
        // The dedup key is per person per day and this sweep runs hourly, so a
        // duplicate (already-announced) birthday must never be emailed again.
        if (!(notification && notification.duplicate)) delivered.push(person);
      } catch (notifErr) {
        logger.error('create_birthday_notification_failed', { error: formatError(notifErr) });
        summary.failed += 1;
      }
    }
    summary.notified = notified;

    // One digest per sweep, not one mail per employee: the office gets a single
    // message listing everybody celebrating today.
    if (delivered.length > 0) {
      const email = await sendNotificationEmail({
        title: "Today's Birthday",
        intro: delivered.length === 1
          ? 'One employee is celebrating a birthday today.'
          : `${delivered.length} employees are celebrating birthdays today.`,
        items: delivered.map((person) => ({
          name: person.full_name,
          detail: formatBirthdayDetail(person),
        })),
        db,
        mailer,
        logger,
      });
      summary.emailed = email.sent ? 1 : 0;
    }

    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'birthday_reminders',
        status: summary.failed > 0 ? 'failed' : 'completed',
        affectedCount: summary.notified,
        successCount: summary.notified,
        failedCount: summary.failed,
        summary,
        triggeredBy: AUTOMATIC_ACTOR,
        db,
      });
    } catch (execErr) {
      logger.error('record_birthday_execution_end_failed', { error: formatError(execErr) });
    }
  } catch (err) {
    logger.error('birthday_reminder_process_failed', { error: formatError(err) });
    summary.failed = 1;
    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'birthday_reminders',
        status: 'failed',
        affectedCount: 0,
        successCount: 0,
        failedCount: 1,
        summary,
        errorDetails: formatError(err).message,
        triggeredBy: AUTOMATIC_ACTOR,
        db,
      });
    } catch (execErr) {
      logger.error('record_birthday_execution_end_failed', { error: formatError(execErr) });
    }
  }

  return summary;
}

function sweepIntervalMs() {
  const configured = Number(process.env.BIRTHDAY_REMINDER_INTERVAL_MS);
  if (Number.isFinite(configured) && configured >= 1000) return configured;
  return DEFAULT_SWEEP_INTERVAL_MS;
}

function startBirthdayReminderScheduler({ intervalMs = sweepIntervalMs(), logger = log, mailer = null } = {}) {
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('birthday_reminder_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
      return await processBirthdayReminders({ logger, mailer });
    } catch (err) {
      logger.error('birthday_reminder_sweep_failed', { error: formatError(err) });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(runNow, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  runNow();
  logger.info('birthday_reminder_scheduler_started', { intervalMs });

  return {
    intervalMs,
    runNow,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  processBirthdayReminders,
  startBirthdayReminderScheduler,
  getTodaysBirthdays,
};
