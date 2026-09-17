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