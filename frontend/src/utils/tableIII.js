// TABLE III — LEAVE CREDITS EARNED IN A MONTH BY OFFICIAL/EMPLOYEE WITHOUT ANY
// VACATION LEAVE CREDIT LEFT.
//
// The 61 reference values live in one file at the repository root so the
// frontend preview and the backend validation read the exact same table. This
// module never interpolates or approximates: a days-present value that is not
// one of the reference keys has no Table III credit.
import TABLE_III_SOURCE from "../../../shared/tableIII.json" with { type: "json" };

export const TABLE_III = TABLE_III_SOURCE;

// The table covers 0.00 through 30.00 days in 0.50-day increments.
export const MAX_DAYS_PRESENT = 30;
export const DAYS_PRESENT_STEP = 0.5;
export const TABLE_III_ENTRY_COUNT = 61;

// "24" -> "24.00" so the lookup uses the reference's own keys. Returns null for
// an out-of-range value or one that is not on a half-day increment.
export function daysPresentKey(value) {
  const days = Number(value);
  if (!Number.isFinite(days)) return null;
  if (days < 0 || days > MAX_DAYS_PRESENT) return null;
  const doubled = days / DAYS_PRESENT_STEP;
  if (Math.abs(doubled - Math.round(doubled)) > 1e-9) return null;
  return days.toFixed(2);
}

// The exact Table III credit for a days-present value, or null when the value
// has no reference entry.
export function tableIIICredit(value) {
  const key = daysPresentKey(value);
  if (!key) return null;
  const credit = TABLE_III[key];
  return typeof credit === "number" ? credit : null;
}

export function isTableIIIDaysPresent(value) {
  return tableIIICredit(value) !== null;
}

// Rows in reference order (30.00 down to 0.00), for tables and tests.
export function tableIIIRows() {
  return Object.entries(TABLE_III).map(([days, credit]) => ({
    days: Number(days),
    credit: Number(credit),
  }));
}
