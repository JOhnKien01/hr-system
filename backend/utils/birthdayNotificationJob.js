const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const crypto = require('crypto');

const log = createLogger('birthday');
const AUTOMATIC_ACTOR = 'System (automatic)';
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

async function getTodaysBirthdays(db = pool) {
  const [rows] = await db.query(`
    SELECT 
      p.personnel_id,
      CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name) AS full_name,
      p.date_of_birth,
      p.employment_type
    FROM personnel p
    WHERE p.deleted_at IS NULL 
      AND p.archived_at IS NULL 
      AND p.trashed_at IS NULL
      AND p.date_of_birth IS NOT NULL
      AND MONTH(p.date_of_birth) = MONTH(CURDATE())
      AND DAY(p.date_of_birth) = DAY(CURDATE())
    ORDER BY p.personnel_id
  `);
  return rows;
}

async function hasBirthdayNotificationToday(db = pool) {
  try {
    const [[row]] = await db.query(
      `SELECT notification_id FROM notifications 
       WHERE type = ? AND DATE(created_at) = CURDATE()
       ORDER BY created_at DESC LIMIT 1`,
      [NOTIFICATION_TYPES.BIRTHDAY]
    );
    return !!row;
  } catch (err) {
    log.error('check_birthday_notification_failed', { error: formatError(err) });
    return false;
  }
}

async function processBirthdayReminders({ db = pool, logger = log } = {}) {
  const executionId = `birthday_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const summary = {
    today: new Date().toISOString().split('T')[0],
    scanned: 0,
    notified: 0,
    skipped: 0,
    failed: 0,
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
    // Prevent duplicate birthday reminders for the same day
    if (await hasBirthdayNotificationToday(db)) {
      summary.skipped = 1;
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'birthday_reminders',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary: { ...summary, note: 'duplicate_prevented' },
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_birthday_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    const birthdays = await getTodaysBirthdays(db);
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

    try {
      await createNotification({
        type: NOTIFICATION_TYPES.BIRTHDAY,
        category: 'reminder',
        title: "Today's Birthdays",
        description: `${birthdays.length} personnel ${birthdays.length === 1 ? 'is' : 'are'} celebrating their ${birthdays.length === 1 ? 'birthday' : 'birthdays'} today.`,
        icon: 'Cake',
        relatedRecordType: 'maintenance',
        relatedRecordId: executionId,
        reason: 'Daily birthday check',
        db,
      });
      summary.notified = birthdays.length;
    } catch (notifErr) {
      logger.error('create_birthday_notification_failed', { error: formatError(notifErr) });
      summary.failed = 1;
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

function startBirthdayReminderScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('birthday_reminder_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
      return await processBirthdayReminders({ logger });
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
