// Keeps the current month's leave accrual present for every eligible plantilla
// employee. Runs at startup (catch-up) and periodically. Safe to run any number
// of times: the ledger's UNIQUE (account, accrual period) key makes repeats
// no-ops. A deployment that has not run migrate_leave_ledger.js yet is logged
// and skipped instead of crashing the server.

const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const {
  ensureAllLeaveLedger,
  currentPeriod,
  ACCRUAL_ACTOR,
  autoAccrualEnabled,
} = require('./leaveLedger');

const log = createLogger('leave-accrual');
const DEFAULT_INTERVAL_MS = 6 * 60 * 60 * 1000;
let timer = null;

async function runLeaveAccrualJob({ triggeredBy = 'system' } = {}) {
  // The ledger is manual: without LEAVE_AUTO_ACCRUAL the sweep does not
  // invent monthly credits the office never entered.
  if (!autoAccrualEnabled()) {
    log.info('leave_accrual_skipped', { triggeredBy, reason: 'auto_accrual_disabled' });
    return null;
  }
  const period = currentPeriod();
  try {
    const result = await ensureAllLeaveLedger(pool, {
      throughPeriod: period,
      actor: ACCRUAL_ACTOR,
    });
    log.info('leave_accrual_run', {
      triggeredBy,
      period,
      employees: result.employees,
      accountsCreated: result.accountsCreated,
      accrualsCreated: result.accrualsCreated,
      failed: result.failed.length,
    });
    return { period, ...result };
  } catch (err) {
    if (err.code === 'ER_NO_SUCH_TABLE') {
      log.warn('leave_accrual_tables_missing', { message: 'Run migrations/migrate_leave_ledger.js' });
    } else {
      log.error('leave_accrual_run_failed', { triggeredBy, period, error: formatError(err) });
    }
    return null;
  }
}

function startLeaveAccrualScheduler() {
  if (timer) return timer;
  runLeaveAccrualJob({ triggeredBy: 'startup' }).catch(() => {});
  const intervalMs = Number(process.env.LEAVE_ACCRUAL_INTERVAL_MS) || DEFAULT_INTERVAL_MS;
  timer = setInterval(() => {
    runLeaveAccrualJob({ triggeredBy: 'schedule' }).catch(() => {});
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = { runLeaveAccrualJob, startLeaveAccrualScheduler, DEFAULT_INTERVAL_MS };
