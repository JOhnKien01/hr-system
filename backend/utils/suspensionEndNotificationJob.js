const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const { philippineToday } = require('./contractSeparationJob');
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

async function processSuspensionEndNotifications({ db = pool, logger = log, now = new Date() } = {}) {
  const executionId = `suspend_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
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
      jobType: 'suspension_end_notifications',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_suspension_end_execution_start_failed', { error: formatError(err) });
  }

  try {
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
      await createNotification({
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

function startSuspensionEndNotificationScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('suspension_end_notification_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
      return await processSuspensionEndNotifications({ logger });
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
  processSuspensionEndNotifications,
  startSuspensionEndNotificationScheduler,
  getSuspensionsEndingToday,
};
