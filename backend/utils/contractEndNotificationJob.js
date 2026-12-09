const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { createNotification, NOTIFICATION_TYPES, recordMaintenanceExecution, recordMaintenanceExecutionDetail } = require('./notificationService');
const { philippineToday } = require('./contractSeparationJob');
<<<<<<< HEAD
=======
const { sendNotificationEmail, dateOnly } = require('./notificationEmail');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
const { LATEST_CSR_JOIN } = require('./contractServiceRecord');
const crypto = require('crypto');

const log = createLogger('contract-end');
const AUTOMATIC_ACTOR = 'System (automatic)';
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

async function getContractsEndingToday(db = pool, now = new Date()) {
  const today = philippineToday(now);
  const [rows] = await db.query(
    `
    SELECT p.personnel_id AS employee_id,
           p.first_name, p.middle_name, p.last_name,
           CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS full_name,
           cet.type_name AS contract_type,
           cur.contract_service_record_id,
           cur.date_from AS engagement_date,
           cur.date_to AS separation_date
    FROM personnel p
    JOIN contract_employment ce ON ce.personnel_id = p.personnel_id
    ${LATEST_CSR_JOIN}
    LEFT JOIN contract_employment_types cet
      ON cet.contract_employment_type_id = COALESCE(cur.contract_employment_type_id, ce.contract_employment_type_id)
    WHERE p.deleted_at IS NULL
      AND p.archived_at IS NULL
      AND p.trashed_at IS NULL
      AND cur.date_to IS NOT NULL
      AND DATE(cur.date_to) = ?
    ORDER BY cur.date_to, p.personnel_id
  `,
    [today]
  );
  return rows;
}

async function hasContractEndNotificationToday(db = pool, now = new Date()) {
  const today = philippineToday(now);
  try {
    const [[row]] = await db.query(
      `SELECT notification_id FROM notifications 
       WHERE type IN (?, ?) AND DATE(CONVERT_TZ(created_at, '+00:00', '+08:00')) = ?
       ORDER BY created_at DESC LIMIT 1`,
      [NOTIFICATION_TYPES.CONTRACT_ENDED, NOTIFICATION_TYPES.CONTRACT_EXPIRATION, today]
    );
    return !!row;
  } catch (err) {
    try {
      const [[row]] = await db.query(
        `SELECT notification_id FROM notifications 
         WHERE type IN (?, ?) AND DATE(created_at) = CURDATE()
         ORDER BY created_at DESC LIMIT 1`,
        [NOTIFICATION_TYPES.CONTRACT_ENDED, NOTIFICATION_TYPES.CONTRACT_EXPIRATION]
      );
      return !!row;
    } catch (err2) {
      log.error('check_contract_end_notification_failed', { error: formatError(err2) });
      return false;
    }
  }
}

<<<<<<< HEAD
async function processContractEndNotifications({ db = pool, logger = log, now = new Date() } = {}) {
=======
async function processContractEndNotifications({ db = pool, logger = log, now = new Date(), mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  const executionId = `contractend_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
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
      jobType: 'contract_end_notifications',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_contract_end_execution_start_failed', { error: formatError(err) });
  }

  try {
    if (await hasContractEndNotificationToday(db, now)) {
      summary.skipped = 1;
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'contract_end_notifications',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary: { ...summary, note: 'duplicate_prevented' },
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_contract_end_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    const contracts = await getContractsEndingToday(db, now);
    summary.scanned = contracts.length;

    if (contracts.length === 0) {
      try {
        await recordMaintenanceExecution({
          executionId,
          jobType: 'contract_end_notifications',
          status: 'completed',
          affectedCount: 0,
          successCount: 0,
          failedCount: 0,
          summary,
          triggeredBy: AUTOMATIC_ACTOR,
          db,
        });
      } catch (execErr) {
        logger.error('record_contract_end_execution_end_failed', { error: formatError(execErr) });
      }
      return summary;
    }

    for (const contract of contracts) {
      try {
        await recordMaintenanceExecutionDetail({
          executionId,
          actionPerformed: 'contract_end_reminder_generated',
          personnelId: contract.employee_id,
          relatedRecordId: contract.contract_service_record_id?.toString(),
          relatedRecordType: 'contract_service_record',
          reason: `Contract ended on ${contract.separation_date}`,
          success: true,
          db,
        });
      } catch (detailErr) {
        logger.error('record_contract_end_detail_failed', { error: formatError(detailErr) });
      }
    }

    try {
      const preview = contracts.slice(0, 3).map(p => p.full_name).filter(Boolean).join(', ');
      const more = contracts.length > 3 ? ` and ${contracts.length - 3} more` : '';
      const names = `${preview}${more}`.trim();
      const description = contracts.length === 1
        ? `${contracts[0].full_name}'s contract ended today.`
        : `${names}' contracts ended today.`;
<<<<<<< HEAD
      await createNotification({
=======
      const notification = await createNotification({
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
        type: NOTIFICATION_TYPES.CONTRACT_ENDED,
        category: 'automatic_hr',
        title: 'Contract Ended',
        description: description,
        message: JSON.stringify({
          count: contracts.length,
          personnel: contracts.map(p => ({ personnel_id: p.employee_id, full_name: p.full_name }))
        }),
        icon: 'FileClock',
        relatedRecordType: 'maintenance',
        relatedRecordId: executionId,
        reason: 'Contract end date check',
        dedupKey: `${NOTIFICATION_TYPES.CONTRACT_ENDED}:${today}`,
        db,
      });
      summary.notified = contracts.length;
<<<<<<< HEAD
=======

      // A dedup no-op means this digest was already sent today (another sweep,
      // a restart or a duplicate row): never mail it a second time.
      const email = notification && notification.duplicate
        ? { sent: false }
        : await sendNotificationEmail({
        title: 'Contract Ended',
        intro: description,
        items: contracts.map((contract) => ({
          name: contract.full_name,
          detail: [
            contract.contract_type,
            contract.separation_date ? `ended ${dateOnly(contract.separation_date)}` : null,
          ].filter(Boolean).join(' · '),
        })),
        db,
        mailer,
        logger,
      });
      summary.emailed = email.sent ? 1 : 0;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (notifErr) {
      logger.error('create_contract_end_notification_failed', { error: formatError(notifErr) });
      summary.failed = 1;
    }

    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'contract_end_notifications',
        status: summary.failed > 0 ? 'failed' : 'completed',
        affectedCount: summary.notified,
        successCount: summary.notified,
        failedCount: summary.failed,
        summary,
        triggeredBy: AUTOMATIC_ACTOR,
        db,
      });
    } catch (execErr) {
      logger.error('record_contract_end_execution_end_failed', { error: formatError(execErr) });
    }
  } catch (err) {
    logger.error('contract_end_notification_process_failed', { error: formatError(err) });
    summary.failed = 1;
    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'contract_end_notifications',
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
      logger.error('record_contract_end_execution_end_failed', { error: formatError(execErr) });
    }
  }

  return summary;
}

function sweepIntervalMs() {
  const configured = Number(process.env.CONTRACT_END_NOTIFICATION_INTERVAL_MS);
  if (Number.isFinite(configured) && configured >= 1000) return configured;
  return DEFAULT_SWEEP_INTERVAL_MS;
}

<<<<<<< HEAD
function startContractEndNotificationScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
=======
function startContractEndNotificationScheduler({ intervalMs = sweepIntervalMs(), logger = log, mailer = null } = {}) {
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('contract_end_notification_sweep_skipped_overlap');
      return null;
    }

    running = true;
    try {
<<<<<<< HEAD
      return await processContractEndNotifications({ logger });
=======
      return await processContractEndNotifications({ logger, mailer });
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    } catch (err) {
      logger.error('contract_end_notification_sweep_failed', { error: formatError(err) });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(runNow, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  runNow();
  logger.info('contract_end_notification_scheduler_started', { intervalMs });

  return {
    intervalMs,
    runNow,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  processContractEndNotifications,
  startContractEndNotificationScheduler,
  getContractsEndingToday,
};
