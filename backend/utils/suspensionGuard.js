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

async function getActiveSuspension(personnelId, db = pool, today = philippineToday()) {
  const [rows] = await db.query(
    `SELECT suspension_id, suspension_start, suspension_end, status, removed_at
       FROM personnel_suspension
      WHERE personnel_id = ?`,
    [personnelId]
  );

  return rows.find((row) => isActiveSuspension(row, today)) || null;
}

async function hasActiveSuspension(personnelId, db = pool, today = philippineToday()) {
  return Boolean(await getActiveSuspension(personnelId, db, today));
}

// True when the given date (YYYY-MM-DD) falls inside an active suspension.
function isDateInSuspension(date, suspension) {
  if (!suspension || !date) return false;
  const d = String(date).slice(0, 10);
  const start = String(suspension.suspension_start || suspension.start_date || '').slice(0, 10);
  const end = String(suspension.suspension_end || suspension.end_date || '').slice(0, 10);
  if (!start) return false;
  return d >= start && (!end || d <= end);
}

// True when a date range overlaps an active suspension window.
function isRangeInSuspension(startDate, endDate, suspension) {
  if (!suspension) return false;
  const start = String(suspension.suspension_start || suspension.start_date || '').slice(0, 10);
  const end = String(suspension.suspension_end || suspension.end_date || '').slice(0, 10);
  if (!start) return false;
  const s = startDate ? String(startDate).slice(0, 10) : start;
  const e = endDate ? String(endDate).slice(0, 10) : (end || start);
  const suspEnd = end || start;
  return s <= suspEnd && start <= e;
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
  getActiveSuspension,
  isActiveSuspension,
  isDateInSuspension,
  isRangeInSuspension,
  rejectActiveSuspension,
};
