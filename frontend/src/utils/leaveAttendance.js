// Days-present derivation used when the attendance endpoint is unavailable.
//
// The backend owns this rule (`backend/utils/leaveAttendance.js`) and re-derives
// the figure on save. This module mirrors it exactly so the picker still fills
// the credit when the API is unreachable (for example a backend that has not
// been updated with `GET /employees/:id/leave-attendance` yet):
//
//   days present = inclusive calendar days in the covered period
//                  - the employee's numeric recorded absences for that month
//
// The result is capped at the 30.00 Table III maximum and is only verified when
// every overlapping absence is numeric and the figure lands on a 0.50-day Table
// III entry. A free-text LWOP remark cannot be deducted, so it is reported as
// unverified rather than guessed.
import { calendarDaysInRange, rangeMonth } from "./leaveCredit.js";
import { MAX_DAYS_PRESENT, tableIIICredit } from "./tableIII.js";

const HALF_DAY_STEP = 0.5;

const round3 = (value) => Math.round(value * 1000) / 1000;

// A leave record only affects the days present of a covered period when it
// actually overlaps that period. Rows carrying a stored covered period or a
// date taken are filtered on that; legacy rows with no date information keep
// the previous month-level behaviour.
function rowAppliesToRange(row, startDate, endDate) {
  const periodStart = row?.periodStart ?? row?.period_start;
  const periodEnd = row?.periodEnd ?? row?.period_end;
  if (periodStart && periodEnd) {
    return String(periodStart) <= endDate && startDate <= String(periodEnd);
  }
  const dateTaken =
    row?.dateTaken ?? row?.date_taken ?? row?.effectiveDate ?? row?.effective_date;
  if (dateTaken) {
    const day = String(dateTaken).slice(0, 10);
    return day >= startDate && day <= endDate;
  }
  return true;
}

function numberOf(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

// A legacy numeric LWOP ("2", "0.5") is a day count; a remark ("LWOP") is not.
function numericRemark(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const days = Number(text);
  return Number.isFinite(days) ? days : null;
}

// rows: the ledger rows already loaded for the employee (VL/SL absences and the
// ABS UND W/O PAY remarks). Voided rows are already excluded from the view.
export function localAttendance({ startDate, endDate, rows = [] } = {}) {
  const month = rangeMonth(startDate);
  const calendarDays = calendarDaysInRange(startDate, endDate);
  if (!month || calendarDays === null) {
    return {
      startDate: startDate || null,
      endDate: endDate || null,
      calendarDays: 0,
      leaveDays: 0,
      daysPresent: null,
      entryCount: 0,
      tableIIICredit: null,
      verified: false,
      notes: ["Select a valid covered period."],
    };
  }

  const inMonth = (rows || []).filter((row) => row && row.period === month);
  let leaveDays = 0;
  const unverified = [];
  let applicableCount = 0;
  for (const row of inMonth) {
    if (!rowAppliesToRange(row, startDate, endDate)) continue;
    applicableCount += 1;
    leaveDays += numberOf(row.vlAbsWithPay) + numberOf(row.slAbsWithPay);
    for (const raw of [row.vlAbsWithoutPay, row.slAbsWithoutPay]) {
      if (raw === null || raw === undefined || String(raw).trim() === "") continue;
      const days = numericRemark(raw);
      if (days === null) unverified.push(`"${String(raw).trim()}"`);
      else leaveDays += days;
    }
  }

  const uncapped = round3(calendarDays - leaveDays);
  const capped = uncapped > MAX_DAYS_PRESENT;
  const daysPresent = round3(Math.max(0, Math.min(MAX_DAYS_PRESENT, uncapped)));
  const onHalfDay =
    Math.abs(daysPresent / HALF_DAY_STEP - Math.round(daysPresent / HALF_DAY_STEP)) < 1e-9;
  const credit = tableIIICredit(daysPresent);
  const notes = [];
  if (unverified.length) {
    notes.push(
      `Recorded leave without pay could not be deducted because it is text: ${unverified.join(", ")}.`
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
    notes.push("No leave or absence is recorded for this period.");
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
    notes,
  };
}
