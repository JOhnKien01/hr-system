// TABLE III — LEAVE CREDITS EARNED IN A MONTH BY OFFICIAL/EMPLOYEE WITHOUT ANY
// VACATION LEAVE CREDIT LEFT.
//
// The reference data lives in shared/tableIII.json so the frontend preview and
// this backend validation use the same 61 entries. There is deliberately no
// interpolation and no 1.25 / 30 fallback: a days-present value that is not one
// of the reference keys has no Table III credit.

const TABLE_III = require('../../shared/tableIII.json');

const MAX_DAYS_PRESENT = 30;
const DAYS_PRESENT_STEP = 0.5;
const TABLE_III_ENTRY_COUNT = 61;

function daysPresentKey(value) {
  const days = Number(value);
  if (!Number.isFinite(days)) return null;
  if (days < 0 || days > MAX_DAYS_PRESENT) return null;
  const doubled = days / DAYS_PRESENT_STEP;
  if (Math.abs(doubled - Math.round(doubled)) > 1e-9) return null;
  return days.toFixed(2);
}

function tableIIICredit(value) {
  const key = daysPresentKey(value);
  if (!key) return null;
  const credit = TABLE_III[key];
  return typeof credit === 'number' ? credit : null;
}

function isTableIIIDaysPresent(value) {
  return tableIIICredit(value) !== null;
}

module.exports = {
  TABLE_III,
  MAX_DAYS_PRESENT,
  DAYS_PRESENT_STEP,
  TABLE_III_ENTRY_COUNT,
  daysPresentKey,
  tableIIICredit,
  isTableIIIDaysPresent,
};
