const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const { philippineToday } = require('./contractSeparationJob');
<<<<<<< HEAD
=======
const { sendNotificationEmail } = require('./notificationEmail');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
const crypto = require('crypto');

const log = createLogger('optional-retirement');
const AUTOMATIC_ACTOR = 'System (automatic)';
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

async function getOptionalRetirementEligible(db = pool, now = new Date()) {
  const today = philippineToday(now);
  const [rows] = await db.query(`
    SELECT 
      p.personnel_id,
      CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
      p.date_of_birth,
      p.employment_type,
      TIMESTAMPDIFF(YEAR, p.date_of_birth, STR_TO_DATE(?, '%Y-%m-%d')) AS age
    FROM personnel p
    WHERE p.deleted_at IS NULL 
      AND p.archived_at IS NULL 
      AND p.trashed_at IS NULL
      AND p.date_of_birth IS NOT NULL
      AND p.employment_type IN ('Official', 'Contract')
      AND MONTH(p.date_of_birth) = MONTH(STR_TO_DATE(?, '%Y-%m-%d'))
      AND DAY(p.date_of_birth) = DAY(STR_TO_DATE(?, '%Y-%m-%d'))
      AND TIMESTAMPDIFF(YEAR, p.date_of_birth, STR_TO_DATE(?, '%Y-%m-%d')) = 60
    ORDER BY p.personnel_id
  `, [today, today, today, today]);
  return rows;
}

async function hasOptionalRetirementNotificationToday(db = pool, now = new Date()) {
  const today = philippineToday(now);
  try {
    const [[row]] = await db.query(
      `SELECT notification_id FROM notifications 
       WHERE type = ? AND DATE(CONVERT_TZ(created_at, '+00:00', '+08:00')) = ?
       ORDER BY created_at DESC LIMIT 1`,
      [NOTIFICATION_TYPES.OPTIONAL_RETIREMENT, today]
    );
    return !!row;
  } catch (err) {
    try {
      const [[row]] = await db.query(
        `SELECT notification_id FROM notifications 
         WHERE type = ? AND DATE(created_at) = CURDATE()
         ORDER BY created_at DESC LIMIT 1`,
        [NOTIFICATION_TYPES.OPTIONAL_RETIREMENT]
      );
      return !!row;
    } catch (err2) {
      log.error('check_optional_retirement_notification_failed', { error: formatError(err2) });
      return false;
    }
  }
}

<<<<<<< HEAD
async function processOptionalRetirementNotifications({ db = pool, logger = log, now = new Date() } = {}) {
=======
async function processOptionalRetirementNotifications({ db = pool, logger = log, now = new Date(), mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  const executionId = `optret_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const today = philippineToday(now);
  const summary = {
    today,
    scanned: 0,
    notified: 0,
    skipped: 0,
    failed: 0,
    executionId,
  };

  try {
    await recordMaintenanceExecution({
      executionId,
      jobType: 'optional_retirement_notifications',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_optional_retirement_execution_start_failed', { error: formatError(err) });
  }

  try {
    if (await hasOptionalRetirementNotificationToday(db, now)) {
      summary.skipped = 1;
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'optional_retirement_notifications',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary: { ...summary, note: 'duplicate_prevented' },
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_optional_retirement_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    const eligible = await getOptionalRetirementEligible(db, now);
    summary.scanned = eligible.length;

    if (eligible.length === 0) {
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'optional_retirement_notifications',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary,
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_optional_retirement_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    for (const person of eligible) {
      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'optional_retirement_reminder_generated',
          personnelId: person.personnel_id,
          relatedRecordId: person.personnel_id?.toString(),
          relatedRecordType: 'personnel',
          reason: `Eligible for optional retirement (age ${person.age})`,
          success: true,
          db,
        });
      } catch (detailErr) {
        logger.error('record_optional_retirement_detail_failed', { error: formatError(detailErr) });
      }
    }

    try {
      const preview = eligible.slice(0, 3).map(p => p.full_name).filter(Boolean).join(', ');
      const more = eligible.length > 3 ? ` and ${eligible.length - 3} more` : '';
      const names = `${preview}${more}`.trim();
      const description = eligible.length === 1
        ? `${eligible[0].full_name} is eligible for optional retirement today.`
        : `${names} are eligible for optional retirement today.`;
<<<<<<< HEAD
      await createNotification({
=======
      const notification = await createNotification({
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
        type: NOTIFICATION_TYPES.OPTIONAL_RETIREMENT,
        category: 'automatic_hr',
        title: 'Optional Retirement Eligibility',
        description: description,
        message: JSON.stringify({
          count: eligible.length,
          personnel: eligible.map(p => ({ personnel_id: p.personnel_id, full_name: p.full_name, age: p.age }))
        }),
        icon: 'UserRound',
        relatedRecordType: 'maintenance',
        relatedRecordId: executionId,
        reason: 'Optional retirement eligibility check',
        dedupKey: `${NOTIFICATION_TYPES.OPTIONAL_RETIREMENT}:${today}`,
        db,
      });
      summary.notified = eligible.length;
<<<<<<< HEAD
=======

      // A dedup no-op means this digest was already sent today: never mail it
      // a second time.
      const email = notification && notification.duplicate
        ? { sent: false }
        : await sendNotificationEmail({
        title: 'Optional Retirement Eligibility',
        intro: description,
        items: eligible.map((person) => ({
          name: person.full_name,
          detail: person.age ? `age ${person.age}` : '',
        })),
        db,
        mailer,
        logger,
      });
      summary.emailed = email.sent ? 1 : 0;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (notifErr) {
      logger.error('create_optional_retirement_notification_failed', { error: formatError(notifErr) });
      summary.failed = 1;
    }

    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'optional_retirement_notifications',
        status: summary.failed > 0 ? 'failed' : 'completed',
        affectedCount: summary.notified,
        successCount: summary.notified,
        failedCount: summary.failed,
        summary,
        triggeredBy: AUTOMATIC_ACTOR,
        db,
      });
    } catch (execErr) {
      logger.error('record_optional_retirement_execution_end_failed', { error: formatError(execErr) });
    }
  } catch (err) {
    logger.error('optional_retirement_notification_process_failed', { error: formatError(err) });
    summary.failed = 1;
    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'optional_retirement_notifications',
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
      logger.error('record_optional_retirement_execution_end_failed', { error: formatError(execErr) });
    }
  }

  return summary;
}

function sweepIntervalMs() {
  const configured = Number(process.env.OPTIONAL_RETIREMENT_NOTIFICATION_INTERVAL_MS);
  if (Number.isFinite(configured) && configured >= 1000) return configured;
  return DEFAULT_SWEEP_INTERVAL_MS;
}

<<<<<<< HEAD
function startOptionalRetirementNotificationScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
=======
function startOptionalRetirementNotificationScheduler({ intervalMs = sweepIntervalMs(), logger = log, mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('optional_retirement_notification_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
<<<<<<< HEAD
      return await processOptionalRetirementNotifications({ logger });
=======
      return await processOptionalRetirementNotifications({ logger, mailer });
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (err) {
      logger.error('optional_retirement_notification_sweep_failed', { error: formatError(err) });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(runNow, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  runNow();
  logger.info('optional_retirement_notification_scheduler_started', { intervalMs });

  return {
    intervalMs,
    runNow,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  processOptionalRetirementNotifications,
  startOptionalRetirementNotificationScheduler,
  getOptionalRetirementEligible,
};
