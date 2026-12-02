const { pool } = require('../config/db');
const { createLogger } = require('./logger');
const { philippineToday } = require('./contractSeparationJob');

const log = createLogger('suspension-guard');

const SUSPENSION_ACTION_RESTRICTED_ERROR =
  'Action unavailable: This employee is currently under suspension.';

function isActiveSuspension(row, today = philippineToday()) {
  if (!row || row.removed_at) return false;

  const status = String(row.status || '').trim().toUpperCase();
  if (status && status !== 'ACTIVE') return false;

  const start = String(row.suspension_start || row.start_date || '').slice(0, 10);
  const end = String(row.suspension_end || row.end_date || '').slice(0, 10);

  return Boolean(start && start <= today && (!end || end >= today));
}

async function hasActiveSuspension(personnelId, db = pool, today = philippineToday()) {
  const [rows] = await db.query(
    `SELECT suspension_start, suspension_end, status, removed_at
       FROM personnel_suspension
      WHERE personnel_id = ?`,
    [personnelId]
  );

  return rows.some((row) => isActiveSuspension(row, today));
}

async function rejectActiveSuspension(
  res,
  personnelId,
  db = pool,
  message = SUSPENSION_ACTION_RESTRICTED_ERROR
) {
  if (!(await hasActiveSuspension(personnelId, db))) return false;

  log.warn('employee_action_blocked_suspended', { employeeId: personnelId });
  res.status(409).json({ error: message });
  return true;
}

module.exports = {
  SUSPENSION_ACTION_RESTRICTED_ERROR,
  hasActiveSuspension,
  isActiveSuspension,
  rejectActiveSuspension,
};
