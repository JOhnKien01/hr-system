import JSZip from "jszip";
import * as XLSX from "xlsx";
import { formatDisplayDate } from "./date.js";
import { cellXml, fetchTemplateBuffer, saveBytes, wrapLines } from "./templateXLSX.js";
import { showError } from "./toast.js";

// Service Record export, built by filling the official template
// (public/templates/Service_Record-1.xlsx): everything about the look
// (logos, merges, fonts, borders, certification block) comes from the
// template — only the white cells are written per employee.
//
// Cell map (read off the template):
//   B11 family name · D11 given name · F11 middle name
//   B14 date of birth · D14 place of birth
//   rows 22–40 record rows (A From, B To, C Designation, D Status, E Salary,
//   F Station, G W/O Pay, H Date/Cause) · row 41 note · row 44 certified
//   correct · B47 date · E47 signatory · E48 signatory position

const SHEET_PATH = "xl/worksheets/sheet1.xml";
export const SERVICE_RECORD_TEMPLATE_NAME = "Service_Record-1.xlsx";

const FIRST_ROW = 22;
const LAST_ROW = 40;
const NOTE_ROW = LAST_ROW + 1;
const COLS = ["A", "B", "C", "D", "E", "F", "G", "H"];

// The record table inside the template: row 21 holds the column headers,
// rows 22-40 hold the records. The preview shows exactly this block.
export const SERVICE_RECORD_HEADER_ROW = FIRST_ROW - 1;
export const SERVICE_RECORD_FIRST_ROW = FIRST_ROW;
const CHARS_PER_LINE = 12;
const LINE_HEIGHT = 15.75;

// Replace the value of an existing template cell, keeping its style.
function setCell(xml, ref, text) {
  const pattern = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  const match = xml.match(pattern);
  if (!match) throw new Error(`Template cell ${ref} not found`);
  const style = /\ss="(\d+)"/.exec(match[1])?.[1] ?? "0";
  return xml.replace(pattern, () => cellXml(ref, style, text));
}

// The style of an existing template cell, so a written value keeps the
// template's own look.
function styleOfCell(xml, ref) {
  const match = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`).exec(xml);
  if (!match) return "0";
  return /\ss="(\d+)"/.exec(match[1])?.[1] ?? "0";
}

const recordRowXml = (rowNum, values, style) => {
  const lines = Math.max(1, ...values.map((value) => wrapLines(value, CHARS_PER_LINE)));
  const cells = COLS.map((col, i) => cellXml(`${col}${rowNum}`, style, values[i])).join("");
  return `<row r="${rowNum}" ht="${lines * LINE_HEIGHT}" customHeight="1">${cells}</row>`;
};

const rowPattern = (rowNum) => new RegExp(`<row r="${rowNum}"(?:\\s[^>]*)?>[\\s\\S]*?</row>`);

// Moves everything from the note row down so inserted records stay above it.
function shiftRowsDown(xml, by) {
  const shiftRef = (ref) => ref.replace(/([A-Z]+)(\d+)/, (_, c, r) => `${c}${Number(r) >= NOTE_ROW ? Number(r) + by : r}`);
  return xml
    .replace(/<row r="(\d+)"([^>]*)>([\s\S]*?)<\/row>/g, (full, r, attrs, inner) => {
      if (Number(r) < NOTE_ROW) return full;
      const cells = inner.replace(/<c r="([A-Z]+\d+)"/g, (_, ref) => `<c r="${shiftRef(ref)}"`);
      return `<row r="${Number(r) + by}"${attrs}>${cells}</row>`;
    })
    .replace(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"\/>/g, (_, a, b) => `<mergeCell ref="${shiftRef(a)}:${shiftRef(b)}"/>`)
    // The sheet's dimension has to grow with it, or the moved rows fall
    // outside it and are dropped when the workbook is read back.
    .replace(
      /<dimension ref="([A-Z]+\d+):([A-Z]+)(\d+)"/,
      (_, start, column, row) => `<dimension ref="${start}:${column}${Number(row) + by}"`,
    );
}

const salaryText = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(value);
  return Number.isNaN(num)
    ? String(value)
    : `₱${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// Same representation the Service Record table shows: the Original Appointment flag
// or the stored separation cause. Nothing is concatenated or invented.
const recordValues = (record, index, lastOpenIndex) => [
  formatDisplayDate(record.date_from),
  record.date_to ? formatDisplayDate(record.date_to) : index === lastOpenIndex ? "Present" : "",
  record.designation ?? "",
  record.status ?? "",
  salaryText(record.salary),
  record.station ?? "",
  record.leave_without_pay ?? "",
  Number(record.is_original_appointment) ? "Original Appointment" : record.separation_cause ?? "",
];

// Pure builder (no fetch/DOM) so it can be verified in Node. Returns the new .xlsx bytes.
// `details` are the values the HR officer may have edited before exporting —
// they override the name and date of birth the record carries.
export async function buildServiceRecordXLSX(templateBuffer, employee, records = [], details = null) {
  const zip = await JSZip.loadAsync(templateBuffer);
  let xml = await zip.file(SHEET_PATH).async("string");

  const values = details || {};
  xml = setCell(xml, "B11", values.familyName ?? employee?.last_name ?? "");
  xml = setCell(xml, "D11", values.givenName ?? employee?.first_name ?? "");
  xml = setCell(xml, "F11", values.middleName ?? employee?.middle_name ?? "");
  xml = setCell(xml, "B14", formatDisplayDate(values.dateOfBirth ?? employee?.date_of_birth));
  xml = setCell(xml, "D14", values.placeOfBirth ?? "");

  // The certification block: the date on the left, the signatory on the right.
  if (values.certificationDate) {
    xml = setCell(xml, "B47", values.certificationDate);
  }
  if (values.signatoryName) {
    xml = setCell(xml, "E47", values.signatoryName);
  }
  if (values.signatoryPosition) {
    xml = setCell(xml, "E48", values.signatoryPosition);
  }

  // The record rows take the style of the template's own empty row.
  const recordStyle = styleOfCell(xml, `A${FIRST_ROW}`);

  const list = records ?? [];
  const extra = Math.max(0, list.length - (LAST_ROW - FIRST_ROW + 1));
  if (extra) xml = shiftRowsDown(xml, extra);

  const lastOpenIndex = list.findLastIndex((record) => !record.date_to);
  let overflow = "";
  // Always rewrite the first row so the template's sample record is cleared.
  for (let i = 0; i < Math.max(list.length, 1); i++) {
    const rowNum = FIRST_ROW + i;
    const row = recordRowXml(
      rowNum,
      list[i] ? recordValues(list[i], i, lastOpenIndex) : Array(8).fill(""),
      recordStyle,
    );
    if (rowNum <= LAST_ROW) xml = xml.replace(rowPattern(rowNum), () => row);
    else overflow += row;
  }
  if (overflow) xml = xml.replace(rowPattern(LAST_ROW), (last) => last + overflow);

  zip.file(SHEET_PATH, xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

const fileSafe = (text) => String(text ?? "").trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_");

export async function exportEmployeeServiceRecordsXLSX(
  employee,
  serviceRecords,
  { details = null } = {}
) {
  if (!employee) {
    showError("No employee data available for export.", { key: "export" });
    return;
  }
  try {
    const buffer = await fetchTemplateBuffer(SERVICE_RECORD_TEMPLATE_NAME);
    const built = await buildServiceRecordXLSX(buffer, employee, serviceRecords, details);

    const name = [fileSafe(employee.first_name), fileSafe(employee.last_name)].filter(Boolean).join("_") || "Employee";
    saveBytes(built, `${name}_Service_Record.xlsx`);
  } catch (err) {
    console.error("Service Record XLSX export failed:", err);
    showError(`Could not export the Service Record: ${err.message}`, {
      key: "export",
    });
  }
}

// The XLSX preview: the real workbook is built and read back, so the
// preview shows the very cells the download writes. Only the record
// table is shown — the letterhead rows above it are not part of the
// data, and the note/certification block below it is not either.
export async function buildServiceRecordXLSXPreview(
  employee,
  serviceRecords = [],
  { templateBytes = null, details = null } = {}
) {
  const buffer =
    templateBytes ?? (await fetchTemplateBuffer(SERVICE_RECORD_TEMPLATE_NAME));
  const built = await buildServiceRecordXLSX(buffer, employee, serviceRecords, details);
  const workbook = XLSX.read(built, { type: "array" });

  return {
    sheets: workbook.SheetNames.map((name) => {
      const all = XLSX.utils.sheet_to_json(workbook.Sheets[name], {
        header: 1,
        blankrows: true,
        defval: "",
      });

      const end = SERVICE_RECORD_FIRST_ROW - 1 + (serviceRecords?.length ?? 0);

      return {
        name,
        rows: all.slice(SERVICE_RECORD_HEADER_ROW - 1, end),
        startRow: SERVICE_RECORD_HEADER_ROW,
      };
    }),
  };
}