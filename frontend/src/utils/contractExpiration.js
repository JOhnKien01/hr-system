// Contract expiration rules — one source of truth for the Contract of
// Service / Job Order page.
//
// Everything is CALENDAR-DATE arithmetic: `separation_date` (Date of
// Separation / End of Contract) is a date, not an instant, so it is never
// pushed through a timezone conversion that could move it a day. "Today" is
// the current date in Asia/Manila (the application's business timezone) and
// differences are counted on UTC day boundaries, so no DST or local offset can
// change the count.
//
//   end before today           → Expired
//   end today                  → Expiring Today
//   end in 1–3 days            → Expires in N Day(s)
//   end in 4+ days / no end    → no warning

export const EXPIRING_SOON_DAYS = 3;

export const MANILA_TIME_ZONE = "Asia/Manila";

// Filter values used by the toolbar dropdown.
export const EXPIRATION_FILTER = {
  TODAY: "today",
  WITHIN_THREE_DAYS: "within3",
  EXPIRED: "expired",
  NOT_EXPIRING: "not_expiring",
};

export const EXPIRATION_FILTER_OPTIONS = [
  { value: EXPIRATION_FILTER.TODAY, label: "Expiring Today" },
  { value: EXPIRATION_FILTER.WITHIN_THREE_DAYS, label: "Expiring Within 3 Days" },
  { value: EXPIRATION_FILTER.EXPIRED, label: "Expired" },
  { value: EXPIRATION_FILTER.NOT_EXPIRING, label: "Not Expiring Soon" },
];

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_DAY = 86400000;

// Today's calendar date in the Philippines as "YYYY-MM-DD", built from the
// formatted parts (not toLocaleDateString) so the result is locale-independent
// and never carries a time or an offset.
export function philippineToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MANILA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const value = (type) => parts.find((part) => part.type === type)?.value ?? "";

  return `${value("year")}-${value("month")}-${value("day")}`;
}

// "YYYY-MM-DD" (or a string whose first 10 characters are that date) to a
// UTC-midnight timestamp. Returns null for anything that is not a real
// calendar date, so a missing or malformed end date never produces a warning.
export function dateOnlyToUtcMs(value) {
  const match = DATE_ONLY_RE.exec(String(value ?? "").trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return timestamp;
}

// Whole days from `today` to `endDate` (negative when the end date is past).
export function daysUntil(endDate, today = philippineToday()) {
  const end = dateOnlyToUtcMs(endDate);
  const start = dateOnlyToUtcMs(today);

  if (end === null || start === null) return null;

  return Math.round((end - start) / MS_PER_DAY);
}

// The expiration the table badge and the toolbar filter both read.
// status: "expired" | "today" | "soon" | "none"
export function getContractExpiration(endDate, today = philippineToday()) {
  const days = daysUntil(endDate, today);

  if (days === null) {
    return { status: "none", days: null, label: "" };
  }

  if (days < 0) return { status: "expired", days, label: "Expired" };
  if (days === 0) return { status: "today", days, label: "Expiring Today" };
  if (days <= EXPIRING_SOON_DAYS) {
    return {
      status: "soon",
      days,
      label: `Expires in ${days} ${days === 1 ? "Day" : "Days"}`,
    };
  }

  return { status: "none", days, label: "" };
}

// True when the contract belongs in the selected toolbar filter.
// "Expiring Within 3 Days" includes today (per the page's rules), and
// "Not Expiring Soon" means no warning at all — expired contracts keep their
// own filter instead of being lumped in with healthy ones.
export function matchesExpirationFilter(expiration, filter) {
  const status = expiration?.status || "none";

  switch (filter) {
    case EXPIRATION_FILTER.TODAY:
      return status === "today";
    case EXPIRATION_FILTER.WITHIN_THREE_DAYS:
      return status === "today" || status === "soon";
    case EXPIRATION_FILTER.EXPIRED:
      return status === "expired";
    case EXPIRATION_FILTER.NOT_EXPIRING:
      return status === "none";
    default:
      return true;
  }
}
