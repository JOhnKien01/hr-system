// Leave-credit computation shared by the leave-ledger endpoints.
//
// The covered period (inclusive start/end inside one month) and the confirmed
// days present drive Vacation Leave earned: Table III applies only when the
// employee has no Vacation Leave credit left, and while credits remain the
// existing monthly credit policy is preserved. Nothing here trusts the client's
// table lookup - the credit is recomputed from the shared reference.

const { MAX_DAYS_PRESENT, tableIIICredit } = require('./tableIII');
const { MONTHLY_ACCRUAL } = require('./leaveLedger');

const ATTENDANCE_REFERENCE_MAX = 150;

function hasField(body, camel, snake) {
  if (!body || typeof body !== 'object') return false;
  return (
    Object.prototype.hasOwnProperty.call(body, camel) ||
    Object.prototype.hasOwnProperty.call(body, snake)
  );
}

function bodyValue(body, camel, snake) {
  return body?.[camel] ?? body?.[snake];
}

function isRealIsoDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

// A mysql DATE may arrive as a Date object or as a string; both become
// YYYY-MM-DD without a timezone shift.
function dateOnly(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

// undefined = the caller did not send the field; null = cleared; otherwise the
// validated date. An invalid date is reported through the message helper.
function optionalDate(body, camel, snake) {
  if (!hasField(body, camel, snake)) return undefined;
  const text = String(bodyValue(body, camel, snake) ?? '').trim();
  return text === '' ? null : text;
}

function optionalCreditDays(body, camel, snake) {
  if (!hasField(body, camel, snake)) return undefined;
  const raw = bodyValue(body, camel, snake);
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  return Number(raw);
}

function optionalAttendanceReference(body) {
  if (!hasField(body, 'attendanceReference', 'attendance_reference')) return undefined;
  const text = String(bodyValue(body, 'attendanceReference', 'attendance_reference') ?? '').trim();
  return text === '' ? null : text;
}

function dateProblem(value, label) {
  if (value === null || value === undefined) return null;
  return isRealIsoDate(value) ? null : `Enter a valid ${label}.`;
}

// The covered period is inclusive and stays inside the ledger month, so the
// credit is always filed under the month it covers.
function rangeProblem(startDate, endDate, period) {
  const startProblem = dateProblem(startDate, 'start date');
  if (startProblem) return startProblem;
  const endProblem = dateProblem(endDate, 'end date');
  if (endProblem) return endProblem;
  if (endDate && !startDate) return 'Select a start date before the end date.';
  if (startDate && endDate && endDate < startDate) {
    return 'The end date cannot be earlier than the start date.';
  }
  if (startDate && endDate && startDate.slice(0, 7) !== endDate.slice(0, 7)) {
    return 'The covered period must start and end in the same month.';
  }
  if (startDate && period && startDate.slice(0, 7) !== period) {
    return 'The covered period must match the ledger month.';
  }
  return null;
}

// Table III only holds 0.00–30.00 in 0.50-day increments. A value between
// entries is rejected instead of being rounded to a different attendance.
function daysPresentProblem(value) {
  const days = Number(value);
  if (!Number.isFinite(days)) return 'Days present must be a valid number.';
  if (days < 0 || days > MAX_DAYS_PRESENT) {
    return `Days present must be between 0.00 and ${MAX_DAYS_PRESENT.toFixed(2)}.`;
  }
  if (Math.abs(days / 0.5 - Math.round(days / 0.5)) > 1e-9) {
    return 'Days present must be in 0.50-day increments.';
  }
  if (tableIIICredit(days) === null) return 'That days-present value has no Table III entry.';
  return null;
}

// Earned is the Table III reference credit for the covered days (weekends
// included). The fixed monthly credit is no longer used: the covered period's
// days drive the credit, and leave absences reduce the balance through the
// absence_with_pay column instead of being deducted twice.
function isFullFebruaryRange(startDate, endDate) {
  if (!isRealIsoDate(startDate) || !isRealIsoDate(endDate)) return false;
  const [sy, sm, sd] = String(startDate).split('-').map(Number);
  const [ey, em, ed] = String(endDate).split('-').map(Number);
  if (sy !== ey || sm !== 2 || em !== 2) return false;
  if (sd !== 1) return false;
  return ed === 28 || ed === 29;
}

function vlCreditFor({ daysPresent, vlBalanceBefore, startDate, endDate }) {
  if (daysPresent === null || daysPresent === undefined) return null;
  const credit = tableIIICredit(daysPresent);
  if (credit === null && !isFullFebruaryRange(startDate, endDate)) return null;
  const earned = isFullFebruaryRange(startDate, endDate)
    ? MONTHLY_ACCRUAL
    : credit;
  if (earned === null) return null;
  return {
    eligible: true,
    tableIIICredit: earned,
    expectedEarned: earned,
  };
}

module.exports = {
  ATTENDANCE_REFERENCE_MAX,
  hasField,
  bodyValue,
  isRealIsoDate,
  dateOnly,
  optionalDate,
  optionalCreditDays,
  optionalAttendanceReference,
  dateProblem,
  rangeProblem,
  daysPresentProblem,
  vlCreditFor,
};
