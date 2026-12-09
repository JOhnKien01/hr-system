// =========================================================
// BIRTHDAY DATE HELPERS
//
// The dashboard's birthday data arrives as display strings without a year
// (e.g. "October 15"). The calendar and the "Birthday Today" highlight both
// need the same month/day parts, so parsing and comparison live here.
// =========================================================

export const BIRTHDAY_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// Parses the existing API date string into a 0-based month and day.
// Returns null for missing or unparseable values.
export function parseBirthdayDate(value) {
  const match = /^([A-Za-z]+)\s+(\d{1,2})$/.exec((value || "").trim());
  if (!match) return null;
  const month = BIRTHDAY_MONTHS.indexOf(match[1]);
  return month === -1 ? null : { month, day: Number(match[2]) };
}

// True when the birthday's month and day match the given local calendar
// parts. The birth year is never part of the comparison, so this stays true
// every year. `date` carries local parts: { month: 0-11, day: 1-31 }.
export function isBirthdayOnDate(birthday, { month, day }) {
  return Boolean(birthday) && birthday.month === month && birthday.day === day;
}
