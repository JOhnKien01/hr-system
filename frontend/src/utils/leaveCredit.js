// Leave-credit computation for the Leave Ledger's Date & Action column.
//
// A covered period (inclusive start and end date inside one month) plus the
// confirmed days present drive the credit:
//   * Table III applies only when the employee has no Vacation Leave credits
//     left (VL balance before the entry <= 0). Its exact reference value is
//     used — never a 1.25 / 30 approximation.
//   * While Vacation Leave credits remain, the existing policy (the standard
//     1.250 monthly credit) is preserved.
//   * Sick Leave is not part of Table III; its existing accrual policy stays.
import { MONTH_NAMES } from "./date.js";
import {
  MAX_DAYS_PRESENT,
  isTableIIIDaysPresent,
  tableIIICredit,
} from "./tableIII.js";

// The existing monthly credit policy (backend MONTHLY_ACCRUAL).
export const STANDARD_MONTHLY_CREDIT = 1.25;

const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (value) => String(value).padStart(2, "0");

// A real calendar date (YYYY-MM-DD) as parts, or null.
export function isoDateParts(value) {
  const text = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isoFromParts({ year, month, day }) {
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;
}

// Inclusive calendar-day span, e.g. 2026-09-01..2026-09-30 -> 30. Null when a
// boundary is missing, invalid, or the end precedes the start.
export function calendarDaysInRange(startDate, endDate) {
  const start = isoDateParts(startDate);
  const end = isoDateParts(endDate);
  if (!start || !end) return null;
  const from = Date.UTC(start.year, start.month - 1, start.day);
  const to = Date.UTC(end.year, end.month - 1, end.day);
  if (to < from) return null;
  return Math.round((to - from) / DAY_MS) + 1;
}

// The ledger month (YYYY-MM) a start date belongs to.
export function rangeMonth(startDate) {
  const start = isoDateParts(startDate);
  return start ? `${start.year}-${pad(start.month)}` : "";
}

// Two inclusive ranges share at least one day.
export function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  if (!isoDateParts(aStart) || !isoDateParts(aEnd)) return false;
  if (!isoDateParts(bStart) || !isoDateParts(bEnd)) return false;
  return aStart <= bEnd && bStart <= aEnd;
}

function shortDate(parts) {
  return `${MONTH_NAMES[parts.month - 1].slice(0, 3)} ${parts.day}`;
}

// "Sep 1 – 30, 2026" / "Dec 28, 2026 – Jan 3, 2027" / "Sep 1, 2026".
export function rangeLabel(startDate, endDate) {
  const start = isoDateParts(startDate);
  if (!start) return "";
  const end = isoDateParts(endDate);
  if (!end) return `${MONTH_NAMES[start.month - 1]} ${start.day}, ${start.year}`;
  if (start.year !== end.year || start.month !== end.month) {
    return `${shortDate(start)}, ${start.year} – ${shortDate(end)}, ${end.year}`;
  }
  return `${shortDate(start)} – ${end.day}, ${end.year}`;
}

// The same range with the full month name, for the Period column where space
// allows it: "September 1 – 30, 2026".
export function fullRangeLabel(startDate, endDate) {
  const start = isoDateParts(startDate);
  if (!start) return "";
  const end = isoDateParts(endDate);
  const startName = MONTH_NAMES[start.month - 1];
  if (!end) return `${startName} ${start.day}, ${start.year}`;
  if (start.year !== end.year || start.month !== end.month) {
    return `${startName} ${start.day}, ${start.year} – ${MONTH_NAMES[end.month - 1]} ${end.day}, ${end.year}`;
  }
  return `${startName} ${start.day} – ${end.day}, ${end.year}`;
}

// The covered period must be inclusive, ordered, and inside one month so it
// matches the ledger period the credit is filed under.
export function rangeError(startDate, endDate) {
  if (!startDate && !endDate) return null;
  if (startDate && !isoDateParts(startDate)) return "Enter a valid start date.";
  if (endDate && !isoDateParts(endDate)) return "Enter a valid end date.";
  if (endDate && !startDate) return "Select a start date first.";
  if (startDate && endDate && endDate < startDate) {
    return "The end date cannot be earlier than the start date.";
  }
  if (startDate && endDate && rangeMonth(startDate) !== rangeMonth(endDate)) {
    return "The covered period must start and end in the same month.";
  }
  return null;
}

// Table III accepts 0.00–30.00 in 0.50-day increments, and only the reference
// values themselves. A computed figure that lands between entries is reported
// instead of being silently rounded.
export function daysPresentError(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const days = Number(text);
  if (!Number.isFinite(days)) return "Days present must be a valid number.";
  if (days < 0 || days > MAX_DAYS_PRESENT) {
    return `Days present must be between 0.00 and ${MAX_DAYS_PRESENT.toFixed(2)}.`;
  }
  if (Math.abs(days / 0.5 - Math.round(days / 0.5)) > 1e-9) {
    return "Days present must be in 0.50-day increments.";
  }
  if (!isTableIIIDaysPresent(days)) {
    return "That days-present value has no Table III entry.";
  }
  return null;
}

// Table III's stated condition: the employee has no Vacation Leave credit left.
export function isFullFebruaryRange(startDate, endDate) {
  const start = isoDateParts(startDate);
  const end = isoDateParts(endDate);
  if (!start || !end) return false;
  if (start.year !== end.year || start.month !== 2 || end.month !== 2) return false;
  if (start.day !== 1) return false;
  return end.day === 28 || end.day === 29;
}

export function vlHasNoCreditsLeft(vlBalanceBefore) {
  return Number(vlBalanceBefore ?? 0) <= 0;
}

// Everything the preview and the row need for one draft.
export function computeLeaveCredit({
  startDate = "",
  endDate = "",
  daysPresent = "",
  vlBalanceBefore = 0,
} = {}) {
  const periodError = rangeError(startDate, endDate);
  const dpError = daysPresentError(daysPresent);
  const hasRange = Boolean(
    isoDateParts(startDate) && isoDateParts(endDate) && !periodError
  );
  const days =
    dpError || String(daysPresent ?? "").trim() === ""
      ? null
      : Number(daysPresent);
  const fullFebruary = hasRange && isFullFebruaryRange(startDate, endDate);
  // A full February (1st through the 28th/29th) earns the standard monthly
  // credit instead of the 28/29-day Table III value, so the month is not
  // short-changed for having fewer calendar days.
  const credit =
    hasRange && days !== null
      ? fullFebruary
        ? STANDARD_MONTHLY_CREDIT
        : tableIIICredit(days)
      : null;
  const eligible = vlHasNoCreditsLeft(vlBalanceBefore);
  // Earned is the Table III reference credit for the covered days. The fixed
  // monthly credit is no longer used; leave absences reduce the balance via
  // the absence_with_pay column instead of being deducted twice.
  const vlEarned = credit === null ? null : credit;

  return {
    calendarDays: calendarDaysInRange(startDate, endDate),
    days,
    credit,
    eligible,
    vlEarned,
    hasRange,
    periodError,
    daysPresentError: dpError,
  };
}
