import * as XLSX from "xlsx";

import { formatServiceDate } from "./positionHistory.js";
import { exportRecordListPDF, recordListFileName } from "./recordListExport.js";
import { saveBytes } from "./templateXLSX.js";

/*
 * Exports for the Position Title History table.
 *
 * One column set feeds both formats, so the spreadsheet and the PDF always
 * carry the same rows in the same order — the rows currently in view (the page
 * passes its sorted list).
 */

const dash = "—";

export const POSITION_HISTORY_COLUMNS = [
  { label: "No.", weight: 5, get: (holder, index) => String(index + 1) },
  { label: "Position Holder", weight: 24, get: (holder) => holder.fullName || dash },
  {
    label: "Employment Status",
    weight: 16,
    get: (holder) => holder.employmentStatus || dash,
  },
  {
    label: "From",
    weight: 13,
    get: (holder) => formatServiceDate(holder.startDate) || "Not recorded",
  },
  {
    label: "To",
    weight: 13,
    get: (holder) => (holder.endDate ? formatServiceDate(holder.endDate) : "Present"),
  },
  { label: "Remarks", weight: 22, get: (holder) => holder.remarks || "" },
  {
    label: "Type",
    weight: 9,
    get: (holder) => (holder.type === "current" ? "Current" : "Previous"),
  },
  { label: "Record Source", weight: 18, get: (holder) => holder.source || "" },
];

export function buildPositionHistoryRows(holders = []) {
  return {
    headers: POSITION_HISTORY_COLUMNS.map((column) => column.label),
    rows: holders.map((holder, index) =>
      POSITION_HISTORY_COLUMNS.map((column) => column.get(holder, index)),
    ),
  };
}

const fileSafe = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "-");

export function positionHistoryFileStem(position = {}) {
  const item = fileSafe(position?.itemNumber);
  return item ? `position-history-${item}` : "position-history";
}

export function positionHistoryFileName(position, ext) {
  return recordListFileName(positionHistoryFileStem(position), ext);
}

// Pure builder: the workbook bytes, so the XLSX can be verified without a DOM.
export function buildPositionHistoryWorkbook(holders = []) {
  const { headers, rows } = buildPositionHistoryRows(holders);
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);

  sheet["!cols"] = [
    { wch: 5 },
    { wch: 30 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 34 },
    { wch: 10 },
    { wch: 26 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Position History");

  return XLSX.write(workbook, { bookType: "xlsx", type: "array" });
}

// Returns the save outcome ("saved" | "initiated" | "canceled" | "failed").
export async function exportPositionHistoryXLSX(holders = [], position = {}) {
  const bytes = buildPositionHistoryWorkbook(holders);
  return saveBytes(bytes, positionHistoryFileName(position, "xlsx"));
}

// Returns the written PDF Blob, or null when the save dialog was cancelled.
export async function exportPositionHistoryPDF(holders = [], position = {}) {
  return exportRecordListPDF(POSITION_HISTORY_COLUMNS, holders, {
    title: "Position Title History",
    subject: [position?.positionTitle, position?.itemNumber].filter(Boolean).join(" — "),
    fileName: positionHistoryFileName(position, "pdf"),
    stem: positionHistoryFileStem(position),
  });
}
