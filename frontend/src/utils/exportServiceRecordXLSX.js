import JSZip from "jszip";
import { formatDisplayDate } from "./date";

// Template-based Service Record export. The official workbook
// (public/templates/service-record-template.xlsx) is loaded read-only into memory,
// its sheet XML is patched cell-by-cell, and the result is saved as a NEW file —
// so logos, merges, fonts, borders and the certification block are untouched.
//
// Cell map (from the template):
//   B10 family name · D10 given name · F10 middle name · B13 date of birth
//   D13 place of birth (not stored by the app → left blank)
//   rows 22–61 record rows (A From, B To, C Designation, D Status, E Salary,
//   F Station, G W/O Pay, H Date/Cause) · row 62 note · rows 64–69 certification

const TEMPLATE_URL = `${import.meta.env?.BASE_URL ?? "/"}templates/service-record-template.xlsx`;
// ponytail: single-sheet template, path hardcoded; resolve via workbook.xml rels if more sheets are added.
const SHEET_PATH = "xl/worksheets/sheet1.xml";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const FIRST_ROW = 22;
const LAST_ROW = 61;
const NOTE_ROW = LAST_ROW + 1;
const COLS = ["A", "B", "C", "D", "E", "F", "G", "H"];
// Style of the template's example record cells (Times 12, centered, wrapped, bordered).
const RECORD_STYLE = 33;
// ponytail: Excel won't auto-fit rows on open, so height is estimated from ~12 chars per
// default-width column; swap for real font metrics if long values still clip.
const CHARS_PER_LINE = 12;
const LINE_HEIGHT = 15.75;

const esc = (value) =>
  String(value)
    .replace(/(?![\t\n\r])\p{Cc}/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const cellXml = (ref, style, text) =>
  text === "" || text == null
    ? `<c r="${ref}" s="${style}"/>`
    : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`;

// Replace the value of an existing template cell, keeping its style.
function setCell(xml, ref, text) {
  const pattern = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  const match = xml.match(pattern);
  if (!match) throw new Error(`Template cell ${ref} not found`);
  const style = /\ss="(\d+)"/.exec(match[1])?.[1] ?? "0";
  return xml.replace(pattern, () => cellXml(ref, style, text));
}

function wrapLines(text) {
  let lines = 1;
  let len = 0;
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (len && len + 1 + word.length <= CHARS_PER_LINE) {
      len += 1 + word.length;
      continue;
    }
    if (len) lines++;
    lines += Math.floor((word.length - 1) / CHARS_PER_LINE);
    len = ((word.length - 1) % CHARS_PER_LINE) + 1;
  }
  return lines;
}

const recordRowXml = (rowNum, values) => {
  const lines = Math.max(1, ...values.map(wrapLines));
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
    alert("No employee data available for export.");
    return;
  }
  try {
    const response = await fetch(TEMPLATE_URL);
    if (!response.ok) throw new Error(`Template not found (${response.status})`);
    const bytes = await buildServiceRecordXLSX(await response.arrayBuffer(), employee, serviceRecords);

    const name = [fileSafe(employee.first_name), fileSafe(employee.last_name)].filter(Boolean).join("_") || "Employee";
    const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name}_Service_Record.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Service Record XLSX export failed:", err);
    alert(`Could not export the Service Record: ${err.message}`);
  }
}
