const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const { philippineToday } = require('./contractSeparationJob');
<<<<<<< HEAD
=======
const { sendNotificationEmail, dateOnly } = require('./notificationEmail');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
const crypto = require('crypto');

const log = createLogger('suspension');
const AUTOMATIC_ACTOR = 'System (automatic)';
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

async function getSuspensionsEndingToday(db = pool, now = new Date()) {
  const today = philippineToday(now);
  const [rows] = await db.query(
    `
    SELECT 
      ps.suspension_id,
      ps.personnel_id,
      ps.suspension_start,
      ps.suspension_end,
      ps.remarks,
      CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name
    FROM personnel_suspension ps
    JOIN personnel p ON p.personnel_id = ps.personnel_id
    WHERE p.deleted_at IS NULL 
      AND p.archived_at IS NULL 
      AND p.trashed_at IS NULL
      AND ps.suspension_end IS NOT NULL
      AND DATE(ps.suspension_end) = ?
    ORDER BY ps.suspension_id
  `,
    [today]
  );
  return rows;
}

async function hasSuspensionEndNotificationToday(db = pool, now = new Date()) {
  const today = philippineToday(now);
  try {
    const [[row]] = await db.query(
      `SELECT notification_id FROM notifications 
       WHERE type = ? AND DATE(CONVERT_TZ(created_at, '+00:00', '+08:00')) = ?
       ORDER BY created_at DESC LIMIT 1`,
      [NOTIFICATION_TYPES.SUSPENSION_ENDED, today]
    );
    return !!row;
  } catch (err) {
    try {
      const [[row]] = await db.query(
        `SELECT notification_id FROM notifications 
         WHERE type = ? AND DATE(created_at) = CURDATE()
         ORDER BY created_at DESC LIMIT 1`,
        [NOTIFICATION_TYPES.SUSPENSION_ENDED]
      );
      return !!row;
    } catch (err2) {
      log.error('check_suspension_end_notification_failed', { error: formatError(err2) });
      return false;
    }
  }
}

// =========================================================================
// AUTOMATIC COMPLETION
//
// A suspension ends on its own: once its end date has fully elapsed the row is
// stamped SERVED here instead of waiting for an administrator to edit or
// reopen it. The end date is inclusive (a term ending today is still Active),
// the comparison uses the Philippine business date, and only live rows are
// touched — so an hourly run, or two runs in a row, can never complete a row
// twice or create another record. The linked service-record mirror is neither
// recreated nor deleted: the Service Record renders the suspension from this
// same personnel_suspension row.
async function completeDueSuspensions({ db = pool, logger = log, now = new Date() } = {}) {
  // Philippine calendar date; suspension_end is a DATE, so a UTC 'today'
  // would mark a term served up to eight hours early.
  const today = philippineToday(now);
  const completed = [];

  try {
    const [due] = await db.query(
      `SELECT suspension_id, personnel_id,
              DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date
       FROM personnel_suspension
       WHERE removed_at IS NULL
         AND suspension_end IS NOT NULL
         AND suspension_end < ?
         AND (status IS NULL OR status = 'ACTIVE')
       ORDER BY suspension_id`,
      [today]
    );

    for (const row of due) {
      // Guarded again in the UPDATE so a concurrent manual removal wins
      // cleanly instead of being overwritten.
      const [result] = await db.query(
        `UPDATE personnel_suspension
            SET status = 'SERVED',
                removed_on = COALESCE(removed_on, suspension_end),
                removed_at = COALESCE(removed_at, NOW())
          WHERE suspension_id = ?
            AND removed_at IS NULL
            AND (status IS NULL OR status = 'ACTIVE')`,
        [row.suspension_id]
      );
      if (!result.affectedRows) continue;
      completed.push(row);
      logger.info('suspension_auto_completed', {
        suspensionId: row.suspension_id,
        endDate: row.end_date,
      });
    }

    return { scanned: due.length, completed };
  } catch (err) {
    logger.error('suspension_auto_completion_failed', { error: formatError(err) });
    return { scanned: 0, completed: [], error: formatError(err).message };
  }
}

<<<<<<< HEAD
async function processSuspensionEndNotifications({ db = pool, logger = log, now = new Date() } = {}) {
=======
async function processSuspensionEndNotifications({ db = pool, logger = log, now = new Date(), mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  const executionId = `suspend_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const today = philippineToday(now);
  const summary = {
    today,
    scanned: 0,
    completed: 0,
    notified: 0,
    skipped: 0,
    failed: 0,
    executionId,
  };

  try {
    await recordMaintenanceExecution({
      executionId,
      jobType: 'suspension_end_notifications',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_suspension_end_execution_start_failed', { error: formatError(err) });
  }

  try {
    // Completion runs before — and independently of — the notification dedup:
    // a finished term must be persisted even when today's notification was
    // already sent (or another sweep already found nothing to notify about).
    const completion = await completeDueSuspensions({ db, logger, now });
    summary.completed = completion.completed.length;

    for (const row of completion.completed) {
      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'suspension_marked_served',
          personnelId: row.personnel_id,
          relatedRecordId: row.suspension_id?.toString(),
          relatedRecordType: 'suspension',
          reason: `Suspension ended on ${row.end_date}`,
          success: true,
          db,
        });
      } catch (detailErr) {
        logger.error('record_suspension_completion_detail_failed', { error: formatError(detailErr) });
      }
    }

    if (await hasSuspensionEndNotificationToday(db, now)) {
      summary.skipped = 1;
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'suspension_end_notifications',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary: { ...summary, note: 'duplicate_prevented' },
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_suspension_end_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    const suspensions = await getSuspensionsEndingToday(db, now);
    summary.scanned = suspensions.length;

    if (suspensions.length === 0) {
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'suspension_end_notifications',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary,
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_suspension_end_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    for (const suspension of suspensions) {
      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'suspension_end_reminder_generated',
          personnelId: suspension.personnel_id,
          relatedRecordId: suspension.suspension_id?.toString(),
          relatedRecordType: 'suspension',
          reason: `Suspension ended on ${suspension.suspension_end}`,
          success: true,
          db,
        });
      } catch (detailErr) {
        logger.error('record_suspension_end_detail_failed', { error: formatError(detailErr) });
      }
    }

    try {
      const preview = suspensions.slice(0, 3).map(p => p.full_name).filter(Boolean).join(', ');
      const more = suspensions.length > 3 ? ` and ${suspensions.length - 3} more` : '';
      const names = `${preview}${more}`.trim();
      const description = suspensions.length === 1
        ? `${suspensions[0].full_name}'s suspension ended today.`
        : `${names}' suspensions ended today.`;
<<<<<<< HEAD
      await createNotification({
=======
      const notification = await createNotification({
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
        type: NOTIFICATION_TYPES.SUSPENSION_ENDED,
        category: 'automatic_hr',
        title: 'Suspension Ended',
        description: description,
        message: JSON.stringify({
          count: suspensions.length,
          personnel: suspensions.map(p => ({ personnel_id: p.personnel_id, full_name: p.full_name }))
        }),
        icon: 'CheckCircle',
        relatedRecordType: 'maintenance',
        relatedRecordId: executionId,
        reason: 'Suspension end date check',
        dedupKey: `${NOTIFICATION_TYPES.SUSPENSION_ENDED}:${today}`,
        db,
      });
      summary.notified = suspensions.length;
<<<<<<< HEAD
=======

      // A dedup no-op means this digest was already sent today: never mail it
      // a second time.
      const email = notification && notification.duplicate
        ? { sent: false }
        : await sendNotificationEmail({
        title: 'Suspension Ended',
        intro: description,
        items: suspensions.map((suspension) => ({
          name: suspension.full_name,
          detail: suspension.suspension_end ? `ended ${dateOnly(suspension.suspension_end)}` : '',
        })),
        db,
        mailer,
        logger,
      });
      summary.emailed = email.sent ? 1 : 0;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (notifErr) {
      logger.error('create_suspension_end_notification_failed', { error: formatError(notifErr) });
      summary.failed = 1;
    }

    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'suspension_end_notifications',
        status: summary.failed > 0 ? 'failed' : 'completed',
        affectedCount: summary.notified,
        successCount: summary.notified,
        failedCount: summary.failed,
        summary,
        triggeredBy: AUTOMATIC_ACTOR,
        db,
      });
    } catch (execErr) {
      logger.error('record_suspension_end_execution_end_failed', { error: formatError(execErr) });
    }
  } catch (err) {
    logger.error('suspension_end_notification_process_failed', { error: formatError(err) });
    summary.failed = 1;
    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'suspension_end_notifications',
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
      logger.error('record_suspension_end_execution_end_failed', { error: formatError(execErr) });
    }
  }

  return summary;
}

function sweepIntervalMs() {
  const configured = Number(process.env.SUSPENSION_END_NOTIFICATION_INTERVAL_MS);
  if (Number.isFinite(configured) && configured >= 1000) return configured;
  return DEFAULT_SWEEP_INTERVAL_MS;
}

<<<<<<< HEAD
function startSuspensionEndNotificationScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
=======
function startSuspensionEndNotificationScheduler({ intervalMs = sweepIntervalMs(), logger = log, mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('suspension_end_notification_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
<<<<<<< HEAD
      return await processSuspensionEndNotifications({ logger });
=======
      return await processSuspensionEndNotifications({ logger, mailer });
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (err) {
      logger.error('suspension_end_notification_sweep_failed', { error: formatError(err) });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(runNow, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  runNow();
  logger.info('suspension_end_notification_scheduler_started', { intervalMs });

  return {
    intervalMs,
    runNow,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  completeDueSuspensions,
  processSuspensionEndNotifications,
  startSuspensionEndNotificationScheduler,
  getSuspensionsEndingToday,
};
