/**
 * Reusable display formatter for dates shown in the UI.
 *
 * Formats a value as a readable "Month D, YYYY" string (e.g.
 * "September 17, 2026") with no timestamp, time-of-day, or timezone text.
 * Accepts "YYYY-MM-DD" strings or Date objects (as returned by mysql2).
 */

const READABLE_DATE_OPTIONS = {
  timeZone: "UTC",
  year: "numeric",
  month: "long",
  day: "numeric",
};

export function formatDisplayDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", READABLE_DATE_OPTIONS);
}

/**
 * Display formatter for a timestamp instant (e.g. the API's
 * "2026-10-22T01:12:30.000Z"). Renders the Philippine calendar day of that
 * instant — formatDisplayDate() is for business dates, which are UTC-pinned
 * so a "YYYY-MM-DD" string never rolls a day backwards.
 */
const INSTANT_DATE_OPTIONS = {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "long",
  day: "numeric",
};

export function formatInstantDate(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", INSTANT_DATE_OPTIONS);
}

/**
 * Today's date in the same "Month D, YYYY" style, formatted in the
 * viewer's local time so it never rolls to the previous/next day
 * the way the UTC-pinned formatDisplayDate() would for "right now".
 */
export function formatToday() {
  return new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
