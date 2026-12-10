import JSZip from "jszip";
import * as XLSX from "xlsx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { formatDisplayDate, MONTH_NAMES } from "./date.js";
import {
  formatIsoLabels,
  particularDateGroups,
  sharedRemarkText,
} from "./leaveParticulars.js";
import { cellXml, fetchTemplateBuffer, saveBytes } from "./templateXLSX.js";
import { savePDFBlob } from "./exportFile.js";
import { showError } from "./toast.js";
import { getExportDefaults } from "./exportDefaults.js";

// Leave Record export, built by filling the official templates in
// public/templates/. The template decides the letterhead, the table, the
// column widths and the print layout; only the employee fields and the ledger
// rows are written here.
//
// The record is printed one table per year: a shaded row carries the year, and
// the rows under it are that year's entries, oldest first. Each year starts a
// new table (with a small gap in the PDF) and, on the PDF, the table grows past
// the template's three rows for as long as the year needs.
//
// PDF page geometry (from the template):
//   names row: y 467.86 (value sits on the line, label below)
//   table top: y 411.91 · template body ends at y 375.43
//   columns: A 18.984, then every boundary through P 986.16
//
// XLSX geometry:
//   names row 8 · labels row 9
//   table headers rows 11-13 · data rows from 14

export const LEAVE_RECORD_PDF_TEMPLATE = "Leave record template.pdf";
export const LEAVE_RECORD_XLSX_TEMPLATE = "Leave record template.xlsx";

const PDF_COLUMNS = [
  18.984, 127.7, 170.42, 213.14, 255.89, 298.61, 341.33, 384.05, 445.63,
  507.19, 568.75, 630.31, 691.9, 753.46, 815.02, 876.6, 986.16,
];
const PDF_TABLE_TOP = 411.91;
const PDF_TEMPLATE_BODY_BOTTOM = 375.43;
const PDF_TABLE_BOTTOM = 46;
const PDF_RECORD_ROW_HEIGHT = 13.2;
const PDF_YEAR_ROW_HEIGHT = 16;
const PDF_TABLE_GAP = 12;
const PDF_BLUE = rgb(159 / 255, 197 / 255, 232 / 255);
const PDF_CELL_SIZE = 6.6;
const PDF_DATE_COLUMN_WIDTH = PDF_COLUMNS[16] - PDF_COLUMNS[15] - 5;
const PDF_NAME_BASELINE = 470.2;

const XLSX_SHEET_PATH = "xl/worksheets/sheet1.xml";
const XLSX_STYLES_PATH = "xl/styles.xml";
const XLSX_WORKBOOK_PATH = "xl/workbook.xml";
const XLSX_COLUMNS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P"];
const XLSX_FIRST_ROW = 14;
// Column P is 22.55 characters wide in the template, so Date & Action is
// wrapped into it instead of running past the printed page to the right.
const XLSX_DATE_ACTION_COLUMN = "P";
const XLSX_DATE_ACTION_CHARS = 24;
const XLSX_ROW_HEIGHT = 15;
// Row 14 of the template is the shaded row, row 15 the plain one.
const XLSX_YEAR_STYLE_ROW = 14;
const XLSX_DATA_STYLE_ROW = 15;

const safe = (value) => (value === null || value === undefined ? "" : String(value));

const periodOf = (record) =>
  record?.period || record?.periodStart || record?.dateTaken || record?.effectiveDate || "";

const recordDateOf = (record) =>
  safe(record?.dateTaken || record?.effectiveDate || record?.periodStart);

// Oldest first, then by the date the leave was taken. The backend deliberately
// shows monetization last in the UI; the official form is chronological.
export function sortLeaveRecords(records = []) {
  return [...(records || [])].sort((left, right) => {
    const leftPeriod = safe(periodOf(left));
    const rightPeriod = safe(periodOf(right));
    if (leftPeriod !== rightPeriod) return leftPeriod.localeCompare(rightPeriod);

    const leftDate = recordDateOf(left);
    const rightDate = recordDateOf(right);
    if (leftDate !== rightDate) return leftDate.localeCompare(rightDate);

    return 0;
  });
}

const yearOf = (record) => {
  const fromPeriod = /^(\d{4})/.exec(safe(periodOf(record)));
  if (fromPeriod) return fromPeriod[1];
  const fromDate = /^(\d{4})-/.exec(recordDateOf(record));
  return fromDate ? fromDate[1] : "";
};

const round3 = (value) => Number(Number(value || 0).toFixed(3));

// A line moves its balance by the credit minus the paid absence, exactly like
// the ledger view on screen.
const balanceDelta = (record, prefix) =>
  round3(
    (Number(record?.[`${prefix}Earned`]) || 0) -
      (Number(record?.[`${prefix}AbsWithPay`]) || 0)
  );

// One table per year, oldest year first. Each table opens with the balance it
// carries in from the earlier years, prints its rows with the running balance
// in the order they appear, and closes with the year's total.
export function leaveRecordTables(records = []) {
  const groups = new Map();
  for (const record of sortLeaveRecords(records)) {
    const year = yearOf(record);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(record);
  }

  let running = { vl: 0, sl: 0 };

  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([year, rows]) => {
      const opening = { ...running };
      const entries = rows.map((record) => {
        running = {
          vl: round3(running.vl + balanceDelta(record, "vl")),
          sl: round3(running.sl + balanceDelta(record, "sl")),
        };
        return { record, vlBalance: running.vl, slBalance: running.sl };
      });

      return { year, records: rows, entries, opening, closing: { ...running } };
    });
}

const isIsoDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text);

const dayParts = (iso) => ({
  month: Number(iso.slice(5, 7)),
  day: Number(iso.slice(8, 10)),
});

const daysInMonth = (year, month) => new Date(Number(year), Number(month), 0).getDate();

const monthLabel = (month) => MONTH_NAMES[Number(month) - 1] || String(month);

// The Period column shows the month and the days the entry covers, because the
// year is on the shaded row above it: a whole month reads "January 1-31", a
// three-day leave "January 10-12", a single day "February 10". Entries that
// only know their month show the whole month.
export function periodDateText(record) {
  const start = safe(record?.periodStart || record?.dateTaken || record?.effectiveDate).slice(0, 10);

  if (isIsoDate(start)) {
    const endText = safe(record?.periodEnd).slice(0, 10);
    const end = isIsoDate(endText) ? endText : start;
    const from = dayParts(start);
    const to = dayParts(end);

    if (from.month === to.month && from.day === to.day) {
      return `${monthLabel(from.month)} ${from.day}`;
    }
    if (from.month === to.month) return `${monthLabel(from.month)} ${from.day}-${to.day}`;
    return `${monthLabel(from.month)} ${from.day}-${monthLabel(to.month)} ${to.day}`;
  }

  const period = safe(periodOf(record));
  const month = /^(\d{4})-(\d{2})$/.exec(period);
  if (month) {
    const number = Number(month[2]);
    return `${monthLabel(number)} 1-${daysInMonth(month[1], number)}`;
  }

  return start;
}

const middleInitial = (value) => {
  const text = safe(value).trim();
  if (!text) return "";
  const first = text.split(/\s+/)[0];
  return `${first[0].toUpperCase()}.`;
};

// Division/Office on the form is the employee's place of assignment, not the
// operating unit and not their position's office.
const officeOf = (employee) =>
  safe(
    employee?.place_name ||
      employee?.place_of_assignment ||
      employee?.placeOfAssignment ||
      employee?.operating_unit_name ||
      employee?.operatingUnitName ||
      employee?.operating_unit ||
      employee?.office ||
      employee?.division
  ).trim();

const firstDayOfService = (employee) =>
  employee?.origin_appointment ||
  employee?.original_appointment ||
  employee?.first_day_of_service ||
  employee?.date_hired ||
  "";

// The first day of service prints the earliest date the leave ledger carries
// (the oldest row's covered date), falling back to the period's first day when
// a legacy row only knows its month.
const firstLedgerDate = (records = []) => {
  const [first] = sortLeaveRecords(records);
  if (!first) return "";

  const start = safe(first.periodStart || first.dateTaken || first.effectiveDate).slice(0, 10);
  if (isIsoDate(start)) return start;

  const period = /^(\d{4})-(\d{2})/.exec(safe(periodOf(first)));
  return period ? `${period[0]}-01` : "";
};

const currentDateInputValue = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
};

// Same Settings → Auto Fill pair as the Service Record form; editable in the
// export sidebar before the file is written.
export const LEAVE_RECORD_DEFAULT_SIGNATORY = {
  get name() {
    return getExportDefaults().serviceRecordSignatoryName;
  },
  get position() {
    return getExportDefaults().serviceRecordSignatoryPosition;
  },
};

// The header and certification values the HR officer can edit in the export
// sidebar before the file is written. They start from the record itself: the
// place of assignment, the ledger's oldest date, today, and the signatory the
// Service Record form uses.
export function createLeaveRecordDetails(employee, records = []) {
  return {
    divisionOffice: officeOf(employee),
    firstDayOfService: firstLedgerDate(records) || firstDayOfService(employee),
    certificationDate: currentDateInputValue(),
    signatoryName: LEAVE_RECORD_DEFAULT_SIGNATORY.name,
    signatoryPosition: LEAVE_RECORD_DEFAULT_SIGNATORY.position,
  };
}

export const LEAVE_RECORD_DETAIL_FIELDS = [
  { key: "divisionOffice", label: "Division/Office", group: "Assignment" },
  {
    key: "firstDayOfService",
    label: "1st Day of Service",
    group: "Assignment",
    type: "date",
  },
  {
    key: "certificationDate",
    label: "Date Certified",
    group: "Certification",
    type: "date",
  },
  { key: "signatoryName", label: "Certified Correct By", group: "Certification" },
  { key: "signatoryPosition", label: "Signatory Position", group: "Certification" },
];

// The two header values the edit fields override, already formatted.
const headerValues = (employee, details) => ({
  office: safe(details?.divisionOffice).trim() || officeOf(employee),
  firstDay: safe(details?.firstDayOfService).trim() || firstDayOfService(employee),
});

const numberText = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return number.toFixed(3).replace(/\.0+$/, "");
};

const numberValue = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const isMonetization = (record) =>
  safe(record?.particulars).trim().toLowerCase() === "monetization";

// Date & Action carries only what was entered for the leave itself: the dates
// picked for each particular ("FL/ML November 9, 2025"), the remark and the
// application reference. Nothing is invented from the reporting period, so a
// row without any of them stays blank.
const dateActionParts = (record) => {
  const entryDate = record?.dateTaken || record?.effectiveDate;

  if (isMonetization(record)) {
    return entryDate ? [formatDisplayDate(entryDate)] : [];
  }

  const parts = [];

  // A legacy row (no covered period) keeps its single Date & Action date.
  if (!record?.periodStart && entryDate) {
    parts.push(formatDisplayDate(entryDate));
  }

  for (const group of particularDateGroups(record?.particularDates)) {
    const dates = formatIsoLabels(group.dates);
    if (dates) parts.push(`${group.short} ${dates}`);
  }

  const remark = sharedRemarkText(record?.particularRemarks);
  if (remark) parts.push(remark);

  const reference = safe(record?.reference).trim();
  if (reference) parts.push(reference);

  return parts.filter(Boolean);
};

// Excel has to wrap the same text inside column P. The parts keep their ";"
// and break between words, so the extra detail sits on the lines below rather
// than spilling past the table.
const dateActionExcelLines = (record) => {
  const parts = dateActionParts(record);
  const lines = [];
  let line = "";

  const wrapWords = (text) => {
    for (const word of text.split(/\s+/).filter(Boolean)) {
      if (line && line.length + 1 + word.length <= XLSX_DATE_ACTION_CHARS) {
        line += ` ${word}`;
      } else {
        if (line) lines.push(line);
        line = word;
      }
    }
  };

  parts.forEach((part, index) => {
    const text = index < parts.length - 1 ? `${part};` : part;
    if (text.length > XLSX_DATE_ACTION_CHARS) {
      wrapWords(text);
      return;
    }
    // Each entered item starts its own line when the rest of the line is
    // already taken, so a date is never cut in half mid-item.
    if (line && line.length + 1 + text.length > XLSX_DATE_ACTION_CHARS) {
      lines.push(line);
      line = "";
    }
    line = line ? `${line} ${text}` : text;
  });

  if (line) lines.push(line);
  return lines;
};

const dateActionExcelText = (record) => dateActionExcelLines(record).join("\n");

// A monetization works on one leave type. The other type's columns are left
// blank rather than repeating its running balance, so the row does not read as
// if both balances moved.
const monetizationTypeOf = (record) => {
  const type = safe(record?.leaveType).trim().toUpperCase();
  if (type === "VL" || type === "SL") return type;
  if (Number(record?.slAbsWithPay) > 0 || Number(record?.slDays) > 0) return "SL";
  return "VL";
};

const rowValues = (entry, dateAction = null) => {
  const record = entry?.record ?? entry;
  const monetization = isMonetization(record);
  const monetizedType = monetization ? monetizationTypeOf(record) : null;
  const vlBalance = entry?.vlBalance ?? numberValue(record?.vlBalance) ?? 0;
  const slBalance = entry?.slBalance ?? numberValue(record?.slBalance) ?? 0;
  const blank = () => ({ text: "" });
  // Absence columns stay blank when nothing was recorded; only a real figure
  // is printed, so a credited month does not read as "0 absent".
  const absence = (value) => {
    const number = numberValue(value);
    return number ? { number } : blank();
  };

  return [
    // A monetization has no reporting month: its date belongs to Date & Action.
    { text: monetization ? "" : periodDateText(record) },
    monetization
      ? { text: "MONETIZATION", span: "particulars" }
      : { number: numberValue(record?.vlFlDays) },
    { number: numberValue(record?.slDays) },
    { number: numberValue(record?.vlDays) },
    { number: numberValue(record?.splDays) },
    { number: numberValue(record?.utDays) },
    { text: safe(record?.othersDays).trim(), others: true },
    monetizedType === "SL" ? blank() : { number: numberValue(record?.vlEarned) },
    monetizedType === "SL" ? blank() : absence(record?.vlAbsWithPay),
    monetizedType === "SL" ? blank() : { number: vlBalance },
    monetizedType === "SL" ? blank() : { text: safe(record?.vlAbsWithoutPay).trim() },
    monetizedType === "VL" ? blank() : { number: numberValue(record?.slEarned) },
    monetizedType === "VL" ? blank() : absence(record?.slAbsWithPay),
    monetizedType === "VL" ? blank() : { number: slBalance },
    monetizedType === "VL" ? blank() : { text: safe(record?.slAbsWithoutPay).trim() },
    { text: dateAction ?? dateActionExcelText(record) },
  ];
};

const cellText = (value) =>
  value?.number !== null && value?.number !== undefined
    ? numberText(value.number)
    : safe(value?.text);

const cellValue = (value) =>
  value?.number !== null && value?.number !== undefined
    ? value.number
    : value?.text ?? "";

// ── PDF ─────────────────────────────────────────────────────────────────

const fitSize = (font, text, width, size, minSize = 4.4) => {
  let next = size;
  while (next > minSize && font.widthOfTextAtSize(text, next) > width) {
    next -= 0.2;
  }
  return next;
};

const drawCentered = (page, font, text, { left, right, y, size = 6.6, minSize = 4.4 }) => {
  const value = safe(text).trim();
  if (!value) return;
  const width = right - left - 3;
  const fontSize = fitSize(font, value, width, size, minSize);
  const textWidth = font.widthOfTextAtSize(value, fontSize);
  page.drawText(value, {
    x: left + Math.max(1.5, (right - left - textWidth) / 2),
    y,
    size: fontSize,
    font,
    color: rgb(0, 0, 0),
  });
};

const drawNames = (page, font, employee, details = null) => {
  const header = headerValues(employee, details);
  const names = [
    { left: PDF_COLUMNS[0], right: PDF_COLUMNS[2], text: employee?.last_name },
    { left: PDF_COLUMNS[4], right: PDF_COLUMNS[7], text: employee?.first_name },
    { left: PDF_COLUMNS[8], right: PDF_COLUMNS[9], text: middleInitial(employee?.middle_name) },
    { left: PDF_COLUMNS[10], right: PDF_COLUMNS[14], text: header.office },
    { left: PDF_COLUMNS[15], right: PDF_COLUMNS[16], text: formatDisplayDate(header.firstDay) },
  ];

  names.forEach(({ left, right, text }) => {
    drawCentered(page, font, text, {
      left,
      right,
      y: PDF_NAME_BASELINE,
      size: 7.4,
      minSize: 5,
    });
  });
};

// Walks the year tables onto pages. A table starts on the next page when its
// year row would not fit together with its first entry; otherwise the table
// simply keeps adding rows below the template's own three, down to the page's
// bottom margin, and continues on a fresh copy of the page after that.
// Date & Action lines, one per entered item, wrapped when an item is wider than
// the column so the text always stays inside the table.
function dateActionLines(font, record) {
  const lines = [];

  for (const part of dateActionParts(record)) {
    let line = "";
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (!line || font.widthOfTextAtSize(next, PDF_CELL_SIZE) <= PDF_DATE_COLUMN_WIDTH) {
        line = next;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }

  return lines;
}

const recordRowHeight = (lines) =>
  Math.max(PDF_RECORD_ROW_HEIGHT, lines.length * (PDF_CELL_SIZE + 1.4) + 2.6);

function layoutLeavePages(tables, font) {
  const pages = [];
  let rows = [];
  let cursor = PDF_TABLE_TOP;

  const flush = () => {
    if (rows.length) pages.push(rows);
    rows = [];
    cursor = PDF_TABLE_TOP;
  };

  for (const table of tables) {
    const block = [
      { kind: "year", year: table.year, height: PDF_YEAR_ROW_HEIGHT },
      { kind: "opening", balances: table.opening, height: PDF_RECORD_ROW_HEIGHT },
      ...table.entries.map((entry) => {
        const lines = dateActionLines(font, entry.record);
        return { kind: "record", entry, lines, height: recordRowHeight(lines) };
      }),
      { kind: "total", balances: table.closing, height: PDF_RECORD_ROW_HEIGHT },
    ];

    if (rows.length) {
      const head = PDF_TABLE_GAP + block[0].height + (block[1]?.height || 0);
      if (cursor - head < PDF_TABLE_BOTTOM) flush();
    }

    block.forEach((row, index) => {
      if (rows.length && index === 0) cursor -= PDF_TABLE_GAP;
      if (rows.length && cursor - row.height < PDF_TABLE_BOTTOM) flush();

      const top = cursor;
      const bottom = cursor - row.height;
      rows.push({ ...row, top, bottom });
      cursor = bottom;
    });
  }

  flush();
  return pages;
}

// A label that owns the whole particulars block (MONETIZATION, BALANCE) clears
// the block's sub-column rules for its row and draws only the outer border.
const mergeParticulars = (page, row) => {
  const left = PDF_COLUMNS[1];
  const right = PDF_COLUMNS[7];

  page.drawRectangle({
    x: left,
    y: row.bottom,
    width: right - left,
    height: row.top - row.bottom,
    color: rgb(1, 1, 1),
  });

  for (const x of [left, right]) {
    page.drawLine({
      start: { x, y: row.bottom },
      end: { x, y: row.top },
      thickness: 0.84,
      color: rgb(0, 0, 0),
    });
  }
  for (const lineY of [row.top, row.bottom]) {
    page.drawLine({
      start: { x: left, y: lineY },
      end: { x: right, y: lineY },
      thickness: 0.84,
      color: rgb(0, 0, 0),
    });
  }
};

const drawRecord = (page, font, boldFont, entry, row) => {
  const values = rowValues(entry);
  const y = row.top - (row.top - row.bottom) / 2 - 2.3;

  drawCentered(page, font, values[0].text, {
    left: PDF_COLUMNS[0],
    right: PDF_COLUMNS[1],
    y,
  });

  if (values[1].span === "particulars") {
    mergeParticulars(page, row);
    drawCentered(page, boldFont, values[1].text, {
      left: PDF_COLUMNS[1],
      right: PDF_COLUMNS[7],
      y,
      size: 7,
    });
  } else {
    for (let index = 1; index <= 6; index += 1) {
      drawCentered(page, font, cellText(values[index]), {
        left: PDF_COLUMNS[index],
        right: PDF_COLUMNS[index + 1],
        y,
      });
    }
  }

  for (let index = 7; index < values.length - 1; index += 1) {
    drawCentered(page, font, cellText(values[index]), {
      left: PDF_COLUMNS[index],
      right: PDF_COLUMNS[index + 1],
      y,
    });
  }

  if (row.lines?.length > 1) {
    const lineHeight = PDF_CELL_SIZE + 1.4;
    let lineY = (row.top + row.bottom) / 2 + (row.lines.length * lineHeight) / 2 - PDF_CELL_SIZE + 1;
    for (const line of row.lines) {
      drawCentered(page, font, line, {
        left: PDF_COLUMNS[15],
        right: PDF_COLUMNS[16],
        y: lineY,
      });
      lineY -= lineHeight;
    }
  } else {
    drawCentered(page, font, cellText(values[15]), {
      left: PDF_COLUMNS[15],
      right: PDF_COLUMNS[16],
      y,
    });
  }
};

const rowBaseline = (row) => row.top - (row.top - row.bottom) / 2 - 2.3;

// The shaded row's BALANCE line: the balance brought in from earlier years.
const drawOpeningRow = (page, font, boldFont, row) => {
  const y = rowBaseline(row);

  mergeParticulars(page, row);
  drawCentered(page, boldFont, "BALANCE", {
    left: PDF_COLUMNS[1],
    right: PDF_COLUMNS[7],
    y,
  });
  drawCentered(page, font, numberText(row.balances.vl), {
    left: PDF_COLUMNS[9],
    right: PDF_COLUMNS[10],
    y,
  });
  drawCentered(page, font, numberText(row.balances.sl), {
    left: PDF_COLUMNS[13],
    right: PDF_COLUMNS[14],
    y,
  });
};

// The closing line, labelled across the row like the ledger table's footer.
const drawTotalRow = (page, font, boldFont, row) => {
  const y = rowBaseline(row);

  page.drawText("Total Balance for the year", {
    x: PDF_COLUMNS[0] + 2,
    y,
    size: 6.6,
    font: boldFont,
    color: rgb(0, 0, 0),
  });
  drawCentered(page, font, numberText(row.balances.vl), {
    left: PDF_COLUMNS[9],
    right: PDF_COLUMNS[10],
    y,
  });
  drawCentered(page, font, numberText(row.balances.sl), {
    left: PDF_COLUMNS[13],
    right: PDF_COLUMNS[14],
    y,
  });
};

// The blue is already painted under the table rules by drawRows, so only the
// year itself is written here - painting it again would cover those rules.
const drawYearRow = (page, boldFont, row) => {
  drawCentered(page, boldFont, row.year, {
    left: PDF_COLUMNS[0],
    right: PDF_COLUMNS[1],
    y: row.top - (row.top - row.bottom) / 2 - 2.6,
    size: 7.6,
  });
};

// The template's own three-row body (the first of them shaded) is cleared and
// its rules are redrawn for however many rows the year tables need.
const drawRows = (page, font, boldFont, rows) => {
  const left = PDF_COLUMNS[0];
  const right = PDF_COLUMNS[PDF_COLUMNS.length - 1];
  const top = rows[0].top;
  const bottom = Math.min(rows[rows.length - 1].bottom, PDF_TEMPLATE_BODY_BOTTOM);

  page.drawRectangle({
    x: left,
    y: bottom,
    width: right - left,
    height: top - bottom,
    color: rgb(1, 1, 1),
  });

  for (const row of rows) {
    if (row.kind !== "year") continue;
    const rowLeft = PDF_COLUMNS[0];
    page.drawRectangle({
      x: rowLeft,
      y: row.bottom,
      width: right - rowLeft,
      height: row.top - row.bottom,
      color: PDF_BLUE,
    });
  }

  for (const row of rows) {
    for (const x of PDF_COLUMNS) {
      page.drawLine({
        start: { x, y: row.bottom },
        end: { x, y: row.top },
        thickness: 0.84,
        color: rgb(0, 0, 0),
      });
    }
    for (const y of [row.top, row.bottom]) {
      page.drawLine({
        start: { x: left, y },
        end: { x: right, y },
        thickness: 0.84,
        color: rgb(0, 0, 0),
      });
    }
  }

  for (const row of rows) {
    if (row.kind === "year") {
      drawYearRow(page, boldFont, row);
      continue;
    }
    if (row.kind === "opening") {
      drawOpeningRow(page, font, boldFont, row);
      continue;
    }
    if (row.kind === "total") {
      drawTotalRow(page, font, boldFont, row);
      continue;
    }
    drawRecord(page, font, boldFont, row.entry, row);
  }
};

// The certification the Service Record form carries, repeated at the foot of
// the leave record: the date certified on the left, the signatory above their
// position on the right.
const PDF_CERT_HEIGHT = 62;
const PDF_CERT_GAP = 28;

function drawCertification(page, font, boldFont, values, top) {
  const black = rgb(0, 0, 0);
  const size = 7.4;
  const left = PDF_COLUMNS[0];
  const right = PDF_COLUMNS[PDF_COLUMNS.length - 1];

  const dateLabel = "Date Certified:";
  page.drawText(dateLabel, { x: left + 2, y: top, size, font, color: black });

  const dateLeft = left + 2 + font.widthOfTextAtSize(dateLabel, size) + 8;
  const dateRight = dateLeft + 118;
  page.drawLine({
    start: { x: dateLeft, y: top - 2.6 },
    end: { x: dateRight, y: top - 2.6 },
    thickness: 0.7,
    color: black,
  });
  drawCentered(page, font, formatDisplayDate(values?.certificationDate), {
    left: dateLeft,
    right: dateRight,
    y: top,
    size,
  });

  const signWidth = 238;
  const signRight = right - 2;
  const signLeft = signRight - signWidth;
  const nameY = top - 34;

  drawCentered(page, font, "Certified correct by:", {
    left: signLeft,
    right: signRight,
    y: top,
    size,
  });
  page.drawLine({
    start: { x: signLeft + 8, y: nameY - 3 },
    end: { x: signRight - 8, y: nameY - 3 },
    thickness: 0.7,
    color: black,
  });
  drawCentered(page, boldFont, safe(values?.signatoryName).trim(), {
    left: signLeft,
    right: signRight,
    y: nameY,
    size: 8.4,
  });
  drawCentered(page, font, safe(values?.signatoryPosition).trim(), {
    left: signLeft,
    right: signRight,
    y: nameY - 13,
    size,
  });
}

export async function buildLeaveRecordPDF(
  templateBuffer,
  employee,
  records = [],
  details = null
) {
  const pdfDoc = await PDFDocument.load(templateBuffer);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const values = { ...createLeaveRecordDetails(employee, records), ...(details || {}) };
  const pageRows = layoutLeavePages(leaveRecordTables(records), font);

  // The certification sits under the last table; when the table already runs
  // down to the bottom margin it gets a page of its own.
  let certPage = pageRows.length - 1;
  let certTop = (pageRows[certPage]?.at(-1)?.bottom ?? PDF_TABLE_TOP) - PDF_CERT_GAP;
  if (certTop - PDF_CERT_HEIGHT < PDF_TABLE_BOTTOM) {
    pageRows.push([]);
    certPage = pageRows.length - 1;
    certTop = PDF_TABLE_TOP - 46;
  }

  // Copy every continuation page before drawing on page one, so a copied
  // page is always the untouched template rather than one with data on it.
  for (let index = 1; index < pageRows.length; index += 1) {
    const [page] = await pdfDoc.copyPages(pdfDoc, [0]);
    pdfDoc.addPage(page);
  }

  pdfDoc.setTitle("Employee's Leave Record");
  pdfDoc.setSubject("Employee's Leave Record");
  pdfDoc.setCreator("HRIS");
  pdfDoc.setProducer("HRIS");

  pdfDoc.getPages().forEach((page, pageIndex) => {
    // The employee's name and assignment are printed once, on the first page;
    // the continuation pages drop the template's blank name row entirely.
    if (pageIndex === 0) {
      drawNames(page, font, employee, values);
    } else {
      page.drawRectangle({
        x: 8,
        y: PDF_NAME_BASELINE - 16,
        width: 992,
        height: 22,
        color: rgb(1, 1, 1),
      });
    }
    const rows = pageRows[pageIndex];
    if (rows?.length) drawRows(page, font, boldFont, rows);

    if (pageIndex === certPage) {
      // A page that carries only the certification does not keep the
      // template's empty ruled rows above it.
      if (!rows?.length) {
        page.drawRectangle({
          x: 10,
          y: PDF_TEMPLATE_BODY_BOTTOM - 6,
          width: 1000,
          height: PDF_TABLE_TOP - PDF_TEMPLATE_BODY_BOTTOM + 44,
          color: rgb(1, 1, 1),
        });
      }
      drawCertification(page, font, boldFont, values, certTop);
    }
  });

  const bytes = await pdfDoc.save();
  return new Blob([bytes], { type: "application/pdf" });
}

// ── XLSX ────────────────────────────────────────────────────────────────

function cellStyle(xml, ref) {
  const match = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>)`).exec(xml);
  if (!match) return null;
  return /\ss="(\d+)"/.exec(match[1])?.[1] ?? "0";
}

function setCell(xml, ref, text, styleOverride = null) {
  const pattern = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  const match = xml.match(pattern);
  if (!match) throw new Error(`Leave record template cell ${ref} not found`);
  const style = styleOverride ?? /\ss="(\d+)"/.exec(match[1])?.[1] ?? "0";
  return xml.replace(pattern, () => cellXml(ref, style, text));
}

function rowStyles(xml, rowNumber) {
  const row = new RegExp(`<row r="${rowNumber}"[^>]*>([\\s\\S]*?)</row>`).exec(xml)?.[1];
  if (!row) return {};
  const styles = {};
  for (const match of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>)/g)) {
    styles[match[1]] = /\ss="(\d+)"/.exec(match[2])?.[1] ?? "0";
  }
  return styles;
}

function recordCell(ref, style, value) {
  if (value === null || value === undefined || value === "") {
    return `<c r="${ref}" s="${style}"/>`;
  }
  if (typeof value === "number") {
    return `<c r="${ref}" s="${style}" t="n"><v>${value}</v></c>`;
  }
  return cellXml(ref, style, value);
}

function recordRowXml(
  rowNumber,
  values,
  styles,
  { thickTop = false, centeredStyle = null, dateActionStyle = null, lines = 1 } = {}
) {
  const cells = XLSX_COLUMNS.map((column, index) => {
    let style = styles[column] || "0";
    if (column === "B" && centeredStyle !== null) style = centeredStyle;
    if (column === XLSX_DATE_ACTION_COLUMN && dateActionStyle !== null) style = dateActionStyle;
    return recordCell(`${column}${rowNumber}`, style, cellValue(values[index]));
  }).join("");

  const border = thickTop ? ' thickTop="1"' : "";
  const height = Math.max(XLSX_ROW_HEIGHT, lines * XLSX_ROW_HEIGHT);
  return `<row r="${rowNumber}" spans="1:16" ht="${height}" customHeight="1"${border} x14ac:dyDescent="0.25">${cells}</row>`;
}

// The BALANCE line (carried in) and the closing total: only the label and the
// two balance columns carry anything.
function balanceRowXml(rowNumber, label, balances, styles, centeredStyle = null) {
  const labelColumn = centeredStyle !== null ? "B" : "A";
  const cells = XLSX_COLUMNS.map((column, index) => {
    let value = "";
    if (column === labelColumn) value = label;
    if (index === 9) value = balances.vl;
    if (index === 13) value = balances.sl;
    const style =
      column === labelColumn && centeredStyle !== null
        ? centeredStyle
        : styles[column] || "0";
    return recordCell(`${column}${rowNumber}`, style, value);
  }).join("");

  return `<row r="${rowNumber}" spans="1:16" ht="15" customHeight="1" x14ac:dyDescent="0.25">${cells}</row>`;
}

function yearRowXml(rowNumber, year, styles, { thickTop = false } = {}) {
  const cells = XLSX_COLUMNS.map((column) =>
    recordCell(`${column}${rowNumber}`, styles[column] || "0", column === "A" ? year : "")
  ).join("");

  const border = thickTop ? ' thickTop="1"' : "";
  return `<row r="${rowNumber}" spans="1:16" ht="16" customHeight="1"${border} x14ac:dyDescent="0.25">${cells}</row>`;
}

// The merged MONETIZATION cell needs to be centred across the particulars
// block, so a centred copy of the data-row cell format is appended to the
// template's styles instead of altering any of the formats already in it.
function addCenteredStyle(stylesXml, baseIndex) {
  const block = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!block) return { xml: stylesXml, index: null };

  const formats = block[2].match(/<xf [\s\S]*?(?:\/>|<\/xf>)/g) || [];
  const base = formats[baseIndex];
  if (!base) return { xml: stylesXml, index: null };

  const attribute = (name, fallback) => new RegExp(`${name}="(\\d+)"`).exec(base)?.[1] ?? fallback;
  const index = Number(block[1]);
  const xf = `<xf numFmtId="0" fontId="${attribute("fontId", "0")}" fillId="${attribute("fillId", "0")}" borderId="${attribute("borderId", "0")}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>`;

  return {
    xml: stylesXml.replace(block[0], `<cellXfs count="${index + 1}">${block[2]}${xf}</cellXfs>`),
    index,
  };
}

// Date & Action has to wrap inside column P, so a wrapped copy of the
// data-row cell format (same font and border, top-aligned so the extra lines
// sit below the first) is appended next to the template's own formats.
function addWrappedStyle(stylesXml, baseIndex) {
  const block = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!block) return { xml: stylesXml, index: null };

  const formats = block[2].match(/<xf [\s\S]*?(?:\/>|<\/xf>)/g) || [];
  const base = formats[baseIndex];
  if (!base) return { xml: stylesXml, index: null };

  const attribute = (name, fallback) => new RegExp(`${name}="(\\d+)"`).exec(base)?.[1] ?? fallback;
  const index = Number(block[1]);
  const xf = `<xf numFmtId="0" fontId="${attribute("fontId", "0")}" fillId="${attribute("fillId", "0")}" borderId="${attribute("borderId", "0")}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`;

  return {
    xml: stylesXml.replace(block[0], `<cellXfs count="${index + 1}">${block[2]}${xf}</cellXfs>`),
    index,
  };
}

function addMerges(xml, refs) {
  if (!refs.length) return xml;
  const match = /<mergeCells count="(\d+)">([\s\S]*?)<\/mergeCells>/.exec(xml);
  if (!match) return xml;
  const count = Number(match[1]) + refs.length;
  const added = refs.map((ref) => `<mergeCell ref="${ref}"/>`).join("");
  return xml.replace(
    match[0],
    `<mergeCells count="${count}">${match[2]}${added}</mergeCells>`
  );
}

const xmlEscape = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// Excel allows 31 characters and none of []:*?/\ in a sheet name, so the tab is
// named for the employee instead of keeping the template's "TEMPLATE".
export function leaveRecordSheetName(employee) {
  const last = safe(employee?.last_name).trim();
  const first = safe(employee?.first_name).trim();
  const name = [last, first].filter(Boolean).join(", ") || "Leave Record";
  return (
    name.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) ||
    "Leave Record"
  );
}

function xlsxNameCells(employee, details = null) {
  const header = headerValues(employee, details);
  return [
    ["A8", safe(employee?.last_name)],
    ["E8", safe(employee?.first_name)],
    ["I8", middleInitial(employee?.middle_name)],
    ["K8", header.office],
    ["P8", header.firstDay ? formatDisplayDate(header.firstDay) : ""],
  ];
}

// The certification block under the tables: the date certified on the left,
// the signatory over their position on the right — the same block the printed
// form carries.
const XLSX_NAME_ROW = 8;
const SIGNATORY_FIRST_COLUMN = "K";
const SIGNATORY_COLUMNS = ["K", "L", "M", "N", "O", "P"];

const signatoryCells = (rowNumber, text, style) =>
  SIGNATORY_COLUMNS.map((column, index) =>
    recordCell(`${column}${rowNumber}`, style, index === 0 ? text : "")
  ).join("");

const plainRowXml = (rowNumber, cells) =>
  `<row r="${rowNumber}" spans="1:16" ht="15" customHeight="1" x14ac:dyDescent="0.25">${cells}</row>`;

// A copy of the template's ruled blank carrying the bold signatory font, so
// the certified name sits on its own line like the printed form's blank.
function addSignatureStyle(stylesXml, fontSourceIndex, ruledSourceIndex) {
  const block = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!block) return { xml: stylesXml, index: null };

  const formats = block[2].match(/<xf [\s\S]*?(?:\/>|<\/xf>)/g) || [];
  const fontSource = formats[fontSourceIndex];
  const ruledSource = formats[ruledSourceIndex];
  if (!fontSource || !ruledSource) return { xml: stylesXml, index: null };

  const fontId = /fontId="(\d+)"/.exec(fontSource)?.[1] ?? "0";
  const borderId = /borderId="(\d+)"/.exec(ruledSource)?.[1] ?? "0";
  const index = Number(block[1]);
  const xf = `<xf numFmtId="0" fontId="${fontId}" fillId="0" borderId="${borderId}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center"/></xf>`;

  return {
    xml: stylesXml.replace(block[0], `<cellXfs count="${index + 1}">${block[2]}${xf}</cellXfs>`),
    index,
  };
}

export function leaveRecordRowCount(records = []) {
  // Year row, BALANCE line, the entries, then the year's total.
  return leaveRecordTables(records).reduce(
    (total, table) => total + 3 + table.entries.length,
    0
  );
}

export async function buildLeaveRecordXLSX(
  templateBuffer,
  employee,
  records = [],
  details = null
) {
  const zip = await JSZip.loadAsync(templateBuffer);
  let xml = await zip.file(XLSX_SHEET_PATH).async("string");

  const stylesXml = await zip.file(XLSX_STYLES_PATH).async("string");
  const values = { ...createLeaveRecordDetails(employee, records), ...(details || {}) };

  // The middle initial keeps the template's format but is centred in its box.
  const middle = addCenteredStyle(stylesXml, Number(cellStyle(xml, "I8") ?? 0));
  let nextStyles = middle.index !== null ? middle.xml : stylesXml;

  for (const [ref, value] of xlsxNameCells(employee, values)) {
    xml = setCell(xml, ref, value, ref === "I8" ? middle.index : null);
  }

  const workbookXml = await zip.file(XLSX_WORKBOOK_PATH).async("string");
  const renamed = workbookXml.replace(
    /<sheet name="[^"]*"/,
    `<sheet name="${xmlEscape(leaveRecordSheetName(employee))}"`
  );
  if (renamed !== workbookXml) zip.file(XLSX_WORKBOOK_PATH, renamed);

  const yearStyles = rowStyles(xml, XLSX_YEAR_STYLE_ROW);
  const dataStyles = rowStyles(xml, XLSX_DATA_STYLE_ROW);
  const centered = addCenteredStyle(nextStyles, Number(dataStyles.B ?? 0));
  if (centered.index !== null) nextStyles = centered.xml;
  const wrapped = addWrappedStyle(nextStyles, Number(dataStyles[XLSX_DATE_ACTION_COLUMN] ?? 1));
  if (wrapped.index !== null) nextStyles = wrapped.xml;
  const signature = addSignatureStyle(
    nextStyles,
    Number(cellStyle(xml, `E${XLSX_NAME_ROW}`) ?? 0),
    Number(cellStyle(xml, `I${XLSX_NAME_ROW}`) ?? 0)
  );
  if (signature.index !== null) nextStyles = signature.xml;
  const centeredPlain = addCenteredStyle(nextStyles, 0);
  if (centeredPlain.index !== null) nextStyles = centeredPlain.xml;
  if (nextStyles !== stylesXml) zip.file(XLSX_STYLES_PATH, nextStyles);

  let rowNumber = XLSX_FIRST_ROW;
  const rows = [];
  const merges = [];

  for (const table of leaveRecordTables(records)) {
    const first = rowNumber === XLSX_FIRST_ROW;
    rows.push(yearRowXml(rowNumber, table.year, yearStyles, { thickTop: first }));
    rowNumber += 1;

    rows.push(
      balanceRowXml(rowNumber, "BALANCE", table.opening, dataStyles, centered.index)
    );
    merges.push(`B${rowNumber}:G${rowNumber}`);
    rowNumber += 1;

    for (const entry of table.entries) {
      const monetization = isMonetization(entry.record);
      const dateActionLines = dateActionExcelLines(entry.record);
      rows.push(
        recordRowXml(rowNumber, rowValues(entry, dateActionLines.join("\n")), dataStyles, {
          centeredStyle: monetization ? centered.index : null,
          dateActionStyle: wrapped.index,
          lines: dateActionLines.length || 1,
        })
      );
      if (monetization) merges.push(`B${rowNumber}:G${rowNumber}`);
      rowNumber += 1;
    }

    rows.push(
      balanceRowXml(rowNumber, "Total Balance for the year", table.closing, dataStyles)
    );
    rowNumber += 1;
  }

  if (rows.length) {
    // The certification block closes the sheet.
    rowNumber += 1;
    const certRow = rowNumber;
    rows.push(
      plainRowXml(
        certRow,
        [
          recordCell(`A${certRow}`, "0", "Date Certified:"),
          recordCell(`D${certRow}`, "0", formatDisplayDate(values.certificationDate)),
          recordCell(`${SIGNATORY_FIRST_COLUMN}${certRow}`, "0", "Certified correct by:"),
        ].join("")
      )
    );
    rowNumber += 1;

    rowNumber += 1;
    const nameRow = rowNumber;
    rows.push(plainRowXml(nameRow, signatoryCells(nameRow, values.signatoryName, signature.index)));
    merges.push(`${SIGNATORY_FIRST_COLUMN}${nameRow}:P${nameRow}`);
    rowNumber += 1;

    const positionRow = rowNumber;
    rows.push(
      plainRowXml(
        positionRow,
        signatoryCells(positionRow, values.signatoryPosition, centeredPlain.index)
      )
    );
    merges.push(`${SIGNATORY_FIRST_COLUMN}${positionRow}:P${positionRow}`);
    rowNumber += 1;


    // The template's three blank data rows are replaced by the real rows.
    xml = xml.replace(
      new RegExp(`<row r="${XLSX_FIRST_ROW}"[\\s\\S]*?(?=<\\/sheetData>)`),
      rows.join("")
    );
    xml = xml.replace(/<dimension ref="A1:P\d+"\/>/, `<dimension ref="A1:P${rowNumber - 1}"/>`);
    xml = addMerges(xml, merges);
  }

  zip.file(XLSX_SHEET_PATH, xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

const fileSafe = (text) =>
  String(text ?? "")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "_");

export function leaveRecordFileName(employee, ext) {
  const name =
    [fileSafe(employee?.first_name), fileSafe(employee?.last_name)]
      .filter(Boolean)
      .join("_") || "Employee";
  return `${name}_Leave_Records.${ext}`;
}

export async function exportEmployeeLeaveRecordsPDF(
  employee,
  records = [],
  { save = true, templateBytes = null, details = null } = {}
) {
  if (!employee) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }

  try {
    const buffer = templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_PDF_TEMPLATE));
    const blob = await buildLeaveRecordPDF(buffer, employee, records, details);

    if (save) {
      const saved = await savePDFBlob(blob, leaveRecordFileName(employee, "pdf"));
      if (saved === "canceled") return null;
    }

    return blob;
  } catch (error) {
    console.error("Leave Record PDF export failed:", error);
    showError("Could not export the Leave Record. Please try again.", { key: "export" });
    return null;
  }
}

export async function exportEmployeeLeaveRecordsXLSX(
  employee,
  records = [],
  { templateBytes = null, details = null } = {}
) {
  if (!employee) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }

  try {
    const buffer = templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_XLSX_TEMPLATE));
    const built = await buildLeaveRecordXLSX(buffer, employee, records, details);
    const fileName = leaveRecordFileName(employee, "xlsx");
    saveBytes(built, fileName);
    return { bytes: built, fileName };
  } catch (error) {
    console.error("Leave Record XLSX export failed:", error);
    showError("Could not export the Leave Record. Please try again.", { key: "export" });
    return null;
  }
}

export async function buildLeaveRecordXLSXPreview(
  employee,
  records = [],
  { templateBytes = null, details = null } = {}
) {
  const buffer = templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_XLSX_TEMPLATE));
  const built = await buildLeaveRecordXLSX(buffer, employee, records, details);
  const workbook = XLSX.read(built, { type: "array" });
  const name = workbook.SheetNames[0];
  const sheet = workbook.Sheets[name];
  const all = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    blankrows: true,
    defval: "",
  });
  // The certification block closes the sheet, under the last table.
  const end = 13 + leaveRecordRowCount(records) + 5;

  return {
    sheets: [
      {
        name,
        rows: all.slice(10, end),
        startRow: 11,
      },
    ],
  };
}
