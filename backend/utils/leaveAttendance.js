// Days-present calculation for a covered period.
//
// The HRIS has NO biometric attendance/DTR feed (no attendance table exists in
// the schema). The only attendance-like record the system holds is the leave
// ledger: paid absences (`absence_with_pay`) and the free-text
// `absence_without_pay` remark (LWOP). So the calculation is:
//
//   days present = inclusive calendar days in the covered period
//                  - leave/absence days recorded for that period
//
// Table III's own scale (0.00-30.00 for a month) is a calendar-day scale, so a
// full month with no absences earns the 30.00-day maximum. The result is capped
// at the 30.00 reference maximum and is only reported as verified when every
// overlapping absence is numeric and the figure lands on a 0.50-day Table III
// entry. A non-numeric LWOP remark cannot be deducted, so it is reported as
// unverified instead of being ignored or guessed.

const { MAX_DAYS_PRESENT, tableIIICredit } = require('./tableIII');

const HALF_DAY_STEP = 0.5;
const ATTENDANCE_BASIS = 'Leave-ledger attendance calculation';
const DAY_MS = 24 * 60 * 60 * 1000;

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

// Inclusive calendar-day span of two YYYY-MM-DD dates.
function calendarDaysBetween(startDate, endDate) {
  const [startYear, startMonth, startDay] = String(startDate).split('-').map(Number);
  const [endYear, endMonth, endDay] = String(endDate).split('-').map(Number);
  const from = Date.UTC(startYear, startMonth - 1, startDay);
  const to = Date.UTC(endYear, endMonth - 1, endDay);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.round((to - from) / DAY_MS) + 1;
}

// A legacy numeric LWOP ("2", "0.5") is a day count; a remark ("LWOP") is not.
function numericDays(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const days = Number(text);
  return Number.isFinite(days) ? days : null;
}

// rows: employee_leave_ledger rows for the SAME month (period = YYYY-MM), each
// with absence_with_pay / absence_without_pay. Voided rows must be filtered by
// the caller. Every row is counted once - a grouped VL+SL entry has one row per
// line and each line's absence is a real deduction, so summing lines is correct
// and never double-counts the group.
// A leave record only affects the days present of a covered period when it
// actually overlaps that period. Rows that carry a stored covered period or a
// date taken are filtered on that; legacy rows with no date information keep
// the previous month-level behaviour so old data is never silently dropped.
function rowAppliesToRange(row, startDate, endDate) {
  const periodStart = row?.period_start ?? row?.periodStart;
  const periodEnd = row?.period_end ?? row?.periodEnd;
  if (periodStart && periodEnd) {
    return String(periodStart) <= endDate && startDate <= String(periodEnd);
  }
  const dateTaken = row?.date_taken ?? row?.dateTaken ?? row?.effectiveDate;
  if (dateTaken) {
    const day = String(dateTaken).slice(0, 10);
    return day >= startDate && day <= endDate;
  }
  return true;
}

function attendanceForPeriod({ startDate, endDate, rows = [] } = {}) {
  const calendarDays = calendarDaysBetween(startDate, endDate);
  if (calendarDays === null) {
    return {
      startDate: startDate || null,
      endDate: endDate || null,
      calendarDays: 0,
      leaveDays: 0,
      daysPresent: null,
      entryCount: 0,
      tableIIICredit: null,
      verified: false,
      basis: ATTENDANCE_BASIS,
      notes: ['Select a valid covered period.'],
    };
  }

  let leaveDays = 0;
  const unverified = [];
  let applicableCount = 0;
  for (const row of rows) {
    if (!rowAppliesToRange(row, startDate, endDate)) continue;
    applicableCount += 1;
    const paid = Number(row.absence_with_pay ?? 0);
    if (Number.isFinite(paid) && paid > 0) leaveDays += paid;

    const raw = row.absence_without_pay;
    if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
      const days = numericDays(raw);
      if (days === null) {
        unverified.push(`"${String(raw).trim()}"`);
      } else {
        leaveDays += days;
      }
    }
  }

  const uncapped = round3(calendarDays - leaveDays);
  const capped = uncapped > MAX_DAYS_PRESENT;
  const daysPresent = round3(Math.max(0, Math.min(MAX_DAYS_PRESENT, uncapped)));
  const onHalfDay = Math.abs(daysPresent / HALF_DAY_STEP - Math.round(daysPresent / HALF_DAY_STEP)) < 1e-9;
  const credit = tableIIICredit(daysPresent);
  const notes = [];
  if (unverified.length) {
    notes.push(
      `Recorded leave without pay could not be deducted because it is text: ${unverified.join(', ')}.`
    );
  }
  if (!onHalfDay) {
    notes.push(
      `${daysPresent.toFixed(2)} days present is not a 0.50-day step, so Table III has no entry for it.`
    );
  }
  if (capped) {
    notes.push(`Capped at the ${MAX_DAYS_PRESENT.toFixed(2)}-day Table III maximum.`);
  }
  if (!applicableCount) {
    notes.push('No leave or absence is recorded for this period.');
  }

  return {
    startDate,
    endDate,
    calendarDays,
    leaveDays: round3(leaveDays),
    daysPresent,
    entryCount: applicableCount,
    tableIIICredit: credit,
    verified: unverified.length === 0 && onHalfDay && credit !== null,
    basis: ATTENDANCE_BASIS,
    notes,
  };
}

module.exports = {
  ATTENDANCE_BASIS,
  calendarDaysBetween,
  numericDays,
  attendanceForPeriod,
};
