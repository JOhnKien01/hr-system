// ---------------------------------------------------------------
// Certificate History / Export Logs — pure display and filtering helpers.
//
// The two tabs share one behaviour: newest first, a text search plus a small
// set of dropdown/date filters, and client-side pagination over the bounded
// feed the API returns. Keeping the logic here makes it testable without a
// browser and keeps both tabs consistent.
// ---------------------------------------------------------------

export const AUDIT_PAGE_SIZE = 8;

const DISPLAY_TIME_ZONE = "Asia/Manila";

const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

// The Philippine calendar day of an instant ("2026-10-26"), used by the date
// range filters. Invalid/missing values return "" and never match a range.
const DAY_KEY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: DISPLAY_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function parseInstant(value) {
  if (!value) return null;

  // A MySQL timestamp ("2026-08-04 09:15:00") has no zone marker; reading it
  // as local time is the same convention the History page uses. An ISO value
  // keeps its own zone.
  const text = String(value);
  const normalized = text.includes("T") ? text : text.replace(" ", "T");
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatAuditTimestamp(value) {
  const date = parseInstant(value);
  return date ? DATE_TIME_FORMAT.format(date) : "Date unavailable";
}

export function auditDayKey(value) {
  const date = parseInstant(value);
  return date ? DAY_KEY_FORMAT.format(date) : "";
}

function withinDateRange(value, from, to) {
  if (!from && !to) return true;

  const key = auditDayKey(value);
  if (!key) return false;
  if (from && key < from) return false;
  if (to && key > to) return false;
  return true;
}

function matchesSearch(value, term) {
  if (!term) return true;
  return String(value || "").toLowerCase().includes(term);
}

// The distinct values of one field, alphabetised, for a FilterDropdown.
export function distinctValues(items = [], getValue) {
  return [...new Set(items.map(getValue).filter(Boolean))].sort((a, b) =>
    String(a).localeCompare(String(b), undefined, { sensitivity: "base" }),
  );
}

export function filterCertificates(
  certificates = [],
  { search = "", certificateType = "", generatedBy = "", from = "", to = "" } = {},
) {
  const term = String(search || "").trim().toLowerCase();

  return certificates.filter((certificate) => {
    if (certificateType && certificate.certificate_type !== certificateType) {
      return false;
    }
    if (generatedBy && certificate.generated_by !== generatedBy) return false;
    if (!withinDateRange(certificate.generated_at, from, to)) return false;

    return (
      matchesSearch(certificate.certificate_type, term) ||
      matchesSearch(certificate.reference_number, term) ||
      matchesSearch(certificate.generated_by, term) ||
      matchesSearch(certificate.employee_name, term) ||
      matchesSearch(certificate.file_name, term) ||
      !term
    );
  });
}

export function filterExportLogs(
  logs = [],
  {
    search = "",
    exportType = "",
    exportFormat = "",
    exportedBy = "",
    status = "",
    from = "",
    to = "",
  } = {},
) {
  const term = String(search || "").trim().toLowerCase();

  return logs.filter((entry) => {
    if (exportType && entry.export_type !== exportType) return false;
    if (exportFormat && entry.export_format !== exportFormat) return false;
    if (exportedBy && entry.exported_by !== exportedBy) return false;
    if (status && entry.status !== status) return false;
    if (!withinDateRange(entry.exported_at, from, to)) return false;

    const employeeNames = (entry.employees || [])
      .map((employee) => employee.employee_name)
      .join(" ");
    const sections = (entry.data_included || []).join(" ");

    return (
      matchesSearch(entry.export_type, term) ||
      matchesSearch(entry.exported_by, term) ||
      matchesSearch(entry.file_name, term) ||
      matchesSearch(employeeNames, term) ||
      matchesSearch(sections, term) ||
      !term
    );
  });
}

// The API already sorts newest first; this keeps that guarantee even if a
// caller filters/reorders the list. Unknown timestamps sink to the bottom.
export function sortNewestFirst(entries = [], getValue = (entry) => entry.generated_at) {
  return [...entries].sort((a, b) => {
    const timeA = parseInstant(getValue(a))?.getTime() ?? 0;
    const timeB = parseInstant(getValue(b))?.getTime() ?? 0;
    return timeB - timeA;
  });
}

// One-based page in, clamped page + slice out.
export function paginate(items = [], page = 1, pageSize = AUDIT_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (currentPage - 1) * pageSize;

  return {
    items: items.slice(start, start + pageSize),
    currentPage,
    totalPages,
    firstResult: items.length === 0 ? 0 : start + 1,
    lastResult: Math.min(start + pageSize, items.length),
  };
}

// "Dela Cruz Juan, Santos Maria and 3 more"
export function employeeSummary(employees = []) {
  const names = employees
    .map((employee) => employee.employee_name)
    .filter(Boolean);

  if (names.length === 0) return "—";
  if (names.length <= 2) return names.join(", ");
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

export function employeeSummaryTitle(employees = []) {
  return employees
    .map((employee) => {
      const item = employee.plantilla_item_no
        ? ` (${employee.plantilla_item_no})`
        : "";
      return `${employee.employee_name}${item}`;
    })
    .filter(Boolean)
    .join("\n");
}

export function formatFileSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
