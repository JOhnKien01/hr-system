/*
 * Pure helpers for the Position Title History detail page.
 *
 * Kept free of React and API imports so the backend detail response and the
 * table components share the same display rules.
 */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const SORT_DIRECTION = {
  recent: "recent",
  oldest: "oldest",
};

// "2021-11-02" -> "Nov 2, 2021". Parsed as a calendar date, not an instant,
// so a YYYY-MM-DD value can never roll back a day in a western timezone.
export function formatServiceDate(value) {
  if (!value) return "";

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    return `${MONTHS[value.getMonth()]} ${value.getDate()}, ${value.getFullYear()}`;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return String(value);

  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return String(value);

  return `${MONTHS[month - 1]} ${day}, ${match[1]}`;
}

export function holderInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) return "?";
  return parts.map((part) => part[0].toUpperCase()).join("");
}

export function isManualHolder(holder) {
  // Backend manual holders carry `canEdit` and `source: "manual"`. The legacy
  // fixture label is kept so the pure helpers remain usable in tests.
  return (
    holder?.canEdit === true ||
    holder?.manualHolderId != null ||
    holder?.source === "manual" ||
    holder?.source === "Manual / Historical Record"
  );
}

export function summarizeHolders(holders = []) {
  const previous = holders.filter(isManualHolder).length;
  return {
    total: holders.length,
    previous,
  };
}

// Always ordered by the real service start date (`From`), never by when the
// record was entered. Records without a start date sort last in both
// directions so a missing date can never hide behind a valid one.
export function sortHolders(holders = [], direction = SORT_DIRECTION.recent) {
  const factor = direction === SORT_DIRECTION.oldest ? 1 : -1;

  return [...holders].sort((a, b) => {
    const left = a?.startDate || "";
    const right = b?.startDate || "";

    if (!left && !right) {
      return String(a?.fullName || "").localeCompare(String(b?.fullName || ""));
    }
    if (!left) return 1;
    if (!right) return -1;

    if (left !== right) return left < right ? -factor : factor;

    // Same start date: the later end date first, then the holder's name so the
    // order stays stable between renders.
    const leftEnd = a?.endDate || "";
    const rightEnd = b?.endDate || "";
    if (leftEnd !== rightEnd) {
      if (!leftEnd) return -1;
      if (!rightEnd) return 1;
      return leftEnd < rightEnd ? factor : -factor;
    }

    return String(a?.fullName || "").localeCompare(String(b?.fullName || ""));
  });
}

export function manualHolderDisplayName(form = {}) {
  const first = String(form.firstName || "").trim();
  const middle = String(form.middleName || "").trim();
  const last = String(form.lastName || "").trim();
  const suffix = String(form.suffixName || "").trim();
  const explicit = String(form.holderName || form.fullName || "").trim();
  if (first || last) {
    const base = [first, middle, last].filter(Boolean).join(" ");
    return suffix ? `${base}, ${suffix}` : base;
  }
  return explicit;
}

export function validateHolderForm(form = {}) {
  const errors = {};
  const usesSplitName =
    Object.prototype.hasOwnProperty.call(form, "firstName") ||
    Object.prototype.hasOwnProperty.call(form, "lastName");

  if (usesSplitName) {
    if (!String(form.firstName || "").trim()) errors.firstName = "First name is required.";
    if (!String(form.lastName || "").trim()) errors.lastName = "Last name is required.";
  } else if (!String(form.holderName || form.fullName || "").trim()) {
    errors.holderName = "Full name is required.";
  }

  if (!String(form.startDate || "").trim()) {
    errors.startDate = "Service start date is required.";
  }
  if (form.startDate && form.endDate && form.endDate < form.startDate) {
    errors.endDate = "Service end date cannot be earlier than the service start date.";
  }

  return errors;
}
