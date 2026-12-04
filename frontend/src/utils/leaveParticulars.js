// Shared definition of the five PARTICULARS leave categories and the helpers
// the leave-date picker needs. One source for their labels and colors keeps the
// sidebar buttons, the shared calendar and the saved-date summaries in sync.

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// `calendar: false` categories (Others) describe a leave type in free text and
// never consume a calendar date.
export const LEAVE_PARTICULARS = [
  {
    key: "vlFlDays",
    short: "FL/ML",
    label: "Family Leave / Maternity Leave",
    leaveType: "Vacation Leave (FL/ML)",
    color: "#2563eb",
    calendar: true,
  },
  {
    key: "slDays",
    short: "SL",
    label: "Sick Leave",
    leaveType: "Sick Leave",
    color: "#16a34a",
    calendar: true,
  },
  {
    key: "vlDays",
    short: "VL",
    label: "Vacation Leave",
    leaveType: "Vacation Leave",
    color: "#1d4ed8",
    calendar: true,
  },
  {
    key: "splDays",
    short: "SPL",
    label: "Special Privilege Leave",
    leaveType: "Special Privilege Leave",
    color: "#9333ea",
    calendar: true,
  },
  {
    key: "wlDays",
    short: "WL",
    label: "Wellness Leave",
    leaveType: "Wellness Leave",
    color: "#d97706",
    calendar: true,
  },
  {
    key: "utDays",
    short: "UT",
    label: "Undertime",
    leaveType: "Undertime",
    color: "#dc2626",
    calendar: true,
  },
  {
    key: "othersDays",
    short: "Others",
    label: "Other Leave",
    leaveType: "Other Leave",
    color: "#64748b",
    calendar: true,
  },
];

const BY_KEY = Object.fromEntries(
  LEAVE_PARTICULARS.map((particular) => [particular.key, particular])
);

// The picker records one shared remark instead of one per category; it lives on
// this key of the existing `particularRemarks` object.
export const SHARED_REMARKS_KEY = "general";

export function particularMeta(key) {
  return BY_KEY[key] || null;
}

function sortedUnique(dates) {
  return [...new Set(Array.isArray(dates) ? dates : [])].sort();
}

// The categories that own at least one saved calendar date, in sidebar order.
// Others (calendar: false) never owns dates, so it is never reported.
export function particularDateGroups(dates) {
  const source = dates && typeof dates === "object" ? dates : {};
  return LEAVE_PARTICULARS.filter(
    (particular) => particular.calendar && sortedUnique(source[particular.key]).length > 0
  ).map((particular) => ({
    key: particular.key,
    short: particular.short,
    color: particular.color,
    label: particular.label,
    dates: sortedUnique(source[particular.key]),
  }));
}

// The shared remark, falling back to any remark saved under a per-category key
// before the shared box existed, so older rows still show their text.
export function sharedRemarkText(remarks) {
  if (!remarks || typeof remarks !== "object") return "";
  const shared = String(remarks[SHARED_REMARKS_KEY] || "").trim();
  if (shared) return shared;
  return Object.keys(remarks)
    .filter((key) => key !== SHARED_REMARKS_KEY)
    .map((key) => String(remarks[key] || "").trim())
    .filter(Boolean)
    .join(" · ");
}

export function particularShort(key) {
  return BY_KEY[key]?.short || "";
}

// The day-count that drives a particular's date selection. Others has no
// day-count of its own; the optional Others number is only informational.
export function particularAmount(draft, key) {
  const raw =
    key === "othersDays" ? draft?.othersNumber : draft?.[key];
  const number = parseFloat(raw);
  return Number.isFinite(number) ? number : 0;
}

// A particular allows exactly as many dates as its entered amount (a half-day
// entry still occupies one calendar date).
export function requiredDateCount(draft, key) {
  return Math.ceil(particularAmount(draft, key));
}

// The ledger month the calendar opens on: the explicit period when present,
// otherwise the covered period's start date.
export function ledgerMonthYear(draft) {
  const period = String(draft?.period || "").trim();
  if (/^\d{4}-\d{2}$/.test(period)) {
    return { year: Number(period.slice(0, 4)), month: Number(period.slice(5, 7)) };
  }
  const start = String(draft?.startDate || "").trim();
  const match = /^(\d{4})-(\d{2})/.exec(start);
  if (match) return { year: Number(match[1]), month: Number(match[2]) };
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function isoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Compact rendering of a list of stored YYYY-MM-DD business dates: consecutive
// days collapse to a range (December 1-4, 2026), gaps stay separate
// (December 10, 14, 17, 2026) and a mix of both is allowed
// (December 1-2, 4, 6, 2026). All dates are assumed to fall in one month/year,
// which is where leave dates for a single particular are recorded.
function parseIsoDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatIsoLabels(isos) {
  const dates = sortedUnique(isos)
    .map(parseIsoDate)
    .filter(Boolean)
    .sort((a, b) => a.getTime() - b.getTime());
  if (dates.length === 0) return "";

  const first = dates[0];
  const sameMonthYear = dates.every(
    (date) =>
      date.getUTCFullYear() === first.getUTCFullYear() &&
      date.getUTCMonth() === first.getUTCMonth()
  );
  if (!sameMonthYear) {
    return dates
      .map((date) =>
        `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(
          date.getUTCDate()
        ).padStart(2, "0")}`
      )
      .map(formatIsoLabel)
      .join(", ");
  }

  const groups = [];
  for (const date of dates) {
    const last = groups[groups.length - 1];
    if (!last || date.getTime() - last.end.getTime() !== 86400000) {
      groups.push({ start: date, end: date });
    } else {
      last.end = date;
    }
  }
  const dayParts = groups.map((group) =>
    group.start.getUTCDate() === group.end.getUTCDate()
      ? String(group.start.getUTCDate())
      : `${group.start.getUTCDate()}-${group.end.getUTCDate()}`
  );
  return `${MONTH_NAMES[first.getUTCMonth()]} ${dayParts.join(", ")}, ${first.getUTCFullYear()}`;
}

// Aliases kept for callers/tests that use a different name for the same helper.
export const formatIsoDateList = formatIsoLabels;
export const formatIsoDates = formatIsoLabels;
export const formatDateRange = formatIsoLabels;
export const formatDateRanges = formatIsoLabels;
export const formatDateList = formatIsoLabels;
export const formatLeaveDates = formatIsoLabels;

// Renders a stored YYYY-MM-DD business date without letting the local timezone
// roll it back a day.
export function formatIsoLabel(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!match) return String(iso || "");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}
