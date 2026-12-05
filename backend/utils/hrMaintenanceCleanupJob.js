const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { recordMaintenanceExecution } = require('./notificationService');
const crypto = require('crypto');

const log = createLogger('hrMaintenanceCleanup');

const AUTOMATIC_ACTOR = 'System (automatic)';
const DEFAULT_RETENTION_DAYS = 90;
const DEFAULT_STALE_RUNNING_HOURS = 2;
const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000; // daily

function retentionDays() {
  const configured = Number(process.env.HR_MAINTENANCE_RETENTION_DAYS);
  if (Number.isFinite(configured) && configured >= 1) return configured;
  return DEFAULT_RETENTION_DAYS;
}

function staleRunningHours() {
  const configured = Number(process.env.HR_MAINTENANCE_STALE_RUNNING_HOURS);
  if (Number.isFinite(configured) && configured >= 1) return configured;
  return DEFAULT_STALE_RUNNING_HOURS;
}

// Mark rows stuck in 'running' (crashed/interrupted runs) as failed so they
// don't accumulate indefinitely and mislead monitoring.
async function reconcileStaleRunningRows({ db = pool, hours = staleRunningHours() } = {}) {
  const [result] = await db.query(
    `UPDATE hr_maintenance_executions
        SET status = 'failed',
            completed_at = NOW(),
            error_details = 'Marked failed: run did not complete (stale running row)'
      WHERE status = 'running'
        AND started_at < (NOW() - INTERVAL ? HOUR)`,
    [hours]
  );
  return result.affectedRows || 0;
}

// Prune old execution rows (details cascade via FK).
async function pruneOldExecutions({ db = pool, days = retentionDays() } = {}) {
  const [result] = await db.query(
    `DELETE FROM hr_maintenance_executions
      WHERE started_at < (NOW() - INTERVAL ? DAY)`,
    [days]
  );
  return result.affectedRows || 0;
}

async function runHrMaintenanceCleanup({ db = pool, logger = log } = {}) {
  const executionId = `hr_maintenance_cleanup_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const summary = { executionId, staleReconciled: 0, pruned: 0, retentionDays: retentionDays() };

  try {
    await recordMaintenanceExecution({
      executionId,
      jobType: 'hr_maintenance_cleanup',
      status: 'running',
      triggeredBy: AUTOMATIC_ACTOR,
      db,
    });
  } catch (err) {
    logger.error('record_cleanup_start_failed', { error: formatError(err) });
  }

  try {
    summary.staleReconciled = await reconcileStaleRunningRows({ db });
    summary.pruned = await pruneOldExecutions({ db });

    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'hr_maintenance_cleanup',
        status: 'completed',
        affectedCount: summary.staleReconciled + summary.pruned,
        successCount: summary.staleReconciled + summary.pruned,
        failedCount: 0,
        summary,
        triggeredBy: AUTOMATIC_ACTOR,
        db,
      });
    } catch (err) {
      logger.error('record_cleanup_end_failed', { error: formatError(err) });
    }

    logger.info('hr_maintenance_cleanup_completed', {
      staleReconciled: summary.staleReconciled,
      pruned: summary.pruned,
      retentionDays: summary.retentionDays,
    });
  } catch (err) {
    logger.error('hr_maintenance_cleanup_failed', { error: formatError(err) });
    try {
      await recordMaintenanceExecution({
        executionId,
        jobType: 'hr_maintenance_cleanup',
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
      logger.error('record_cleanup_fail_failed', { error: formatError(execErr) });
    }
  }

  return summary;
}

function sweepIntervalMs() {
  const configured = Number(process.env.HR_MAINTENANCE_CLEANUP_INTERVAL_MS);
  if (Number.isFinite(configured) && configured >= 60000) return configured;
  return DEFAULT_INTERVAL_MS;
}

function startHrMaintenanceCleanupScheduler({ intervalMs = sweepIntervalMs(), logger = log } = {}) {
  let running = false;

  const runNow = async () => {
    if (running) {
      logger.debug('hr_maintenance_cleanup_skipped_overlap');
      return null;
    }
    running = true;
    try {
      return await runHrMaintenanceCleanup({ logger });
    } catch (err) {
      logger.error('hr_maintenance_cleanup_sweep_failed', { error: formatError(err) });
      return null;
    } finally {
      running = false;
    }
  };

  const timer = setInterval(runNow, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();

  // Run once on startup so stale rows get reconciled and old data trimmed
  // without waiting for the first daily tick.
  runNow();
  logger.info('hr_maintenance_cleanup_scheduler_started', {
    intervalMs,
    retentionDays: retentionDays(),
    staleRunningHours: staleRunningHours(),
  });

  return {
    intervalMs,
    runNow,
    stop() {
      clearInterval(timer);
    },
  };
}

module.exports = {
  runHrMaintenanceCleanup,
  startHrMaintenanceCleanupScheduler,
  reconcileStaleRunningRows,
  pruneOldExecutions,
  retentionDays,
  staleRunningHours,
};
