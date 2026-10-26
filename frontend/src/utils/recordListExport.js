import { exportTemplatePDF } from "./exportTemplatePDF.js";
import { formatDisplayDate, formatInstantDate } from "./date.js";
import { formatEmployeeName } from "./display.js";

// ─────────────────────────────────────────────────────────────
// RECORD LIST PDF — the table of records a page is showing,
// printed on the official DOTr letterhead.
//
// This is the same document the Employees page writes for
// "Employee Data Only": the letterhead template carries the logos and the
// agency header, and only the table is drawn on top of it. Each page owns
// its own column set; one builder turns any of them into the file, so the
// preview and the download can never drift apart.
// ─────────────────────────────────────────────────────────────

const dash = "—";

const textOf = (value) => {
  const str = value === null || value === undefined ? "" : String(value).trim();
  return str || dash;
};

const nameOf = (record) =>
  String(record?.full_name ?? "").trim() ||
  formatEmployeeName(record) ||
  dash;

const hiredOn = (record) =>
  record?.engagement_date ? formatDisplayDate(record.engagement_date) : dash;

const separatedOn = (record) =>
  record?.separation_date ? formatDisplayDate(record.separation_date) : dash;

// Archiving / trashing happen at an instant, not on a business date — the
// Philippine calendar day of that instant is printed (as the tables do).
const instantOn = (value) => (value ? formatInstantDate(value) : dash);

const sequence = (_, index) => String(index + 1);

// ── CONTRACT OF SERVICE / JOB ORDER (active list) ────────────
export const CONTRACT_LIST_COLUMNS = [
  { label: "No.", weight: 6, get: sequence },
  { label: "Full Name", weight: 26, get: nameOf },
  { label: "Sex", weight: 9, get: (record) => textOf(record.sex) },
  { label: "Civil Status", weight: 12, get: (record) => textOf(record.civil_status) },
  { label: "Date Hired", weight: 14, get: hiredOn },
  {
    label: "Employment Status",
    weight: 18,
    get: (record) => textOf(record.employment_status_name),
  },
];

// ── ARCHIVED / TRASHED EMPLOYEES ─────────────────────────────
const employeeRecordColumns = (dateLabel, dateKey) => [
  { label: "No.", weight: 5, get: sequence },
  {
    label: "Plantilla Item Number",
    weight: 24,
    get: (record) => textOf(record.plantilla_item_no),
  },
  { label: "Position Title", weight: 24, get: (record) => textOf(record.position_title) },
  { label: "Full Name", weight: 22, get: nameOf },
  { label: "Operating Unit", weight: 22, get: (record) => textOf(record.operating_unit_name) },
  {
    label: "Place of Assignment",
    weight: 22,
    get: (record) => textOf(record.place_name),
  },
  {
    label: dateLabel,
    weight: 16,
    get: (record) => instantOn(record[dateKey] ?? record.deleted_at),
  },
];

// ── ARCHIVED / TRASHED CONTRACTS ─────────────────────────────
const contractRecordColumns = (dateLabel, dateKey) => [
  { label: "No.", weight: 6, get: sequence },
  { label: "Full Name", weight: 26, get: nameOf },
  {
    label: "Contract Type",
    weight: 18,
    get: (record) => textOf(record.employment_status_name),
  },
  { label: "Date Hired", weight: 14, get: hiredOn },
  { label: "Date of Separation", weight: 16, get: separatedOn },
  {
    label: dateLabel,
    weight: 16,
    get: (record) => instantOn(record[dateKey] ?? record.deleted_at),
  },
];

export const ARCHIVED_EMPLOYEE_COLUMNS = employeeRecordColumns(
  "Date Archived",
  "archived_at",
);
export const ARCHIVED_CONTRACT_COLUMNS = contractRecordColumns(
  "Date Archived",
  "archived_at",
);
export const TRASHED_EMPLOYEE_COLUMNS = employeeRecordColumns(
  "Date Trashed",
  "trashed_at",
);
export const TRASHED_CONTRACT_COLUMNS = contractRecordColumns(
  "Date Trashed",
  "trashed_at",
);

// The file the export writes: the report's name and the date it was made.
export function recordListFileName(stem, ext = "pdf") {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");

  return `${stem}-${yyyy}-${mm}-${dd}.${ext}`;
}

/**
 * One row of table cells: every column's value for the record. The row
 * number comes from the position in the list, so the printed document is
 * numbered exactly like the table the user is looking at.
 */
export function buildRecordListRows(columns = [], records = []) {
  return records.map((record, index) =>
    columns.map((column) => column.get(record, index)),
  );
}

/**
 * Builds (and, unless `save: false`, writes) a PDF holding one or more
 * record tables — the Archive page prints its employees, its contracts, or
 * both in one document.
 *
 * `reports` is a list of { title, columns, records, pageBreakBefore? }.
 * A report with `pageBreakBefore` starts on a fresh page, so two lists never
 * run into each other.
 *
 * `save: false` returns the Blob — that Blob is what the export preview
 * shows. `templateBytes` skips the template download (used by the tests).
 */
export async function exportRecordListsPDF(
  reports = [],
  { title = null, subject = null, fileName = null, save = true, templateBytes = null } = {},
) {
  const documentTitle = title ?? reports[0]?.title ?? "Records";

  return exportTemplatePDF({
    blocks: reports.map((report, index) => ({
      kind: "table",
      title: report.title,
      headers: report.columns.map((column) => column.label),
      colWeights: report.columns.map((column) => column.weight),
      rows: buildRecordListRows(report.columns, report.records),
      emptyText: "No records to display.",
      pageBreakBefore: Boolean(report.pageBreakBefore) && index > 0,
    })),
    title: documentTitle,
    subject: subject ?? documentTitle,
    fileName: fileName ?? recordListFileName("records", "pdf"),
    save,
    templateBytes,
    // The tight type keeps every column of the table on one portrait page —
    // the same density the Employee Data Only roster uses.
    compact: true,
  });
}

/**
 * The single-table case: one column set, one list of records. Used by the
 * Trash Bin, whose export covers the tab it is showing.
 */
export async function exportRecordListPDF(
  columns = [],
  records = [],
  {
    title = "Records",
    subject = null,
    fileName = null,
    stem = "records",
    save = true,
    templateBytes = null,
  } = {},
) {
  return exportRecordListsPDF([{ title, columns, records }], {
    title,
    subject,
    fileName: fileName ?? recordListFileName(stem, "pdf"),
    save,
    templateBytes,
  });
}
