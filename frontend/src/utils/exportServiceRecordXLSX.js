import JSZip from "jszip";
import * as XLSX from "xlsx";
import { formatDisplayDate } from "./date.js";
import { cellXml, fetchTemplateBuffer, saveBytes, wrapLines } from "./templateXLSX.js";
import { showError } from "./toast.js";

// Service Record export, built by filling the official template
// (public/templates/service-record-template.xlsx): everything about the look
// (logos, merges, fonts, borders, certification block) comes from the
// template — only the white cells below are written per employee.
//
// Cell map:
//   B10 family name · D10 given name · F10 middle name · B13 date of birth
//   D13 place of birth (not stored by the app → left blank)
//   rows 22–61 record rows (A From, B To, C Designation, D Status, E Salary,
//   F Station, G W/O Pay, H Date/Cause) · row 62 note · rows 64–69 certification

const SHEET_PATH = "xl/worksheets/sheet1.xml";
const TEMPLATE_NAME = "service-record-template.xlsx";

const FIRST_ROW = 22;
const LAST_ROW = 61;
const NOTE_ROW = LAST_ROW + 1;
const COLS = ["A", "B", "C", "D", "E", "F", "G", "H"];

// The record table inside the template: row 21 holds the column headers,
// rows 22-61 hold the records. The preview shows exactly this block.
export const SERVICE_RECORD_HEADER_ROW = FIRST_ROW - 1;
export const SERVICE_RECORD_FIRST_ROW = FIRST_ROW;
// Style of the template's example record cells (Times 12, centered, wrapped, bordered).
const RECORD_STYLE = 33;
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

const recordRowXml = (rowNum, values) => {
  const lines = Math.max(1, ...values.map((value) => wrapLines(value, CHARS_PER_LINE)));
  const cells = COLS.map((col, i) => cellXml(`${col}${rowNum}`, RECORD_STYLE, values[i])).join("");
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
    .replace(/<mergeCell ref="([A-Z]+\d+):([A-Z]+\d+)"\/>/g, (_, a, b) => `<mergeCell ref="${shiftRef(a)}:${shiftRef(b)}"/>`);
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
export async function buildServiceRecordXLSX(templateBuffer, employee, records = []) {
  const zip = await JSZip.loadAsync(templateBuffer);
  let xml = await zip.file(SHEET_PATH).async("string");

  xml = setCell(xml, "B10", employee?.last_name ?? "");
  xml = setCell(xml, "D10", employee?.first_name ?? "");
  xml = setCell(xml, "F10", employee?.middle_name ?? "");
  xml = setCell(xml, "B13", formatDisplayDate(employee?.date_of_birth));
  xml = setCell(xml, "D13", "");

  const list = records ?? [];
  const extra = Math.max(0, list.length - (LAST_ROW - FIRST_ROW + 1));
  if (extra) xml = shiftRowsDown(xml, extra);

  const lastOpenIndex = list.findLastIndex((record) => !record.date_to);
  let overflow = "";
  // Always rewrite the first row so the template's sample record is cleared.
  for (let i = 0; i < Math.max(list.length, 1); i++) {
    const rowNum = FIRST_ROW + i;
    const row = recordRowXml(rowNum, list[i] ? recordValues(list[i], i, lastOpenIndex) : Array(8).fill(""));
    if (rowNum <= LAST_ROW) xml = xml.replace(rowPattern(rowNum), () => row);
    else overflow += row;
  }
  if (overflow) xml = xml.replace(rowPattern(LAST_ROW), (last) => last + overflow);

  zip.file(SHEET_PATH, xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

const fileSafe = (text) => String(text ?? "").trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "_");

export async function exportEmployeeServiceRecordsXLSX(employee, serviceRecords) {
  if (!employee) {
    showError("No employee data available for export.", { key: "export" });
    return;
  }
  try {
    const buffer = await fetchTemplateBuffer(TEMPLATE_NAME);
    const built = await buildServiceRecordXLSX(buffer, employee, serviceRecords);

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
  { templateBytes = null } = {}
) {
  const buffer = templateBytes ?? (await fetchTemplateBuffer(TEMPLATE_NAME));
  const built = await buildServiceRecordXLSX(buffer, employee, serviceRecords);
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