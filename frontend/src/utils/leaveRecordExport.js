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
import {
  isMonetization,
  monetizationReasonInAction,
  monetizationReasonOf,
  monetizationTypeOf,
} from "./leaveMonetization.js";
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
//   output: A4 landscape, scaled uniformly from the template; the header is
//   pinned near the top and the table grows into the remaining height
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
const PDF_RECORD_ROW_HEIGHT = 16.04;
const PDF_YEAR_ROW_HEIGHT = 16.04;
const PDF_TABLE_GAP = 12;
const PDF_BLUE = rgb(159 / 255, 197 / 255, 232 / 255);
const PDF_CELL_SIZE = 7.2;
const PDF_DATE_COLUMN_WIDTH = PDF_COLUMNS[16] - PDF_COLUMNS[15] - 5;
const PDF_NAME_BASELINE = 470.2;
const PDF_CERT_HEIGHT = 62;
const PDF_CERT_GAP = 28;

// The official form is 1008 x 612 points (landscape) and is scaled uniformly
// to A4 landscape so the exported PDF prints on A4 bond paper. The scale is
// limited by width; the leftover height is spent on the table, never above the
// letterhead. The template's topmost logo sits at y 554.1 in form space.
const PDF_A4_PAGE = {
  width: 841.89,
  height: 595.28,
  sourceWidth: 1008,
  sourceHeight: 612,
  headerTop: 554.1,
  headerMargin: 20, // header sits inside the 1 inch top margin
  sideMargin: 36, // 0.5 inch on each side
  bottomMargin: 72, // 1 inch footer
};
PDF_A4_PAGE.scale = Math.min(
  (PDF_A4_PAGE.width - 2 * PDF_A4_PAGE.sideMargin) / PDF_A4_PAGE.sourceWidth,
  PDF_A4_PAGE.height / PDF_A4_PAGE.sourceHeight
);
PDF_A4_PAGE.offsetX =
  (PDF_A4_PAGE.width - PDF_A4_PAGE.sourceWidth * PDF_A4_PAGE.scale) / 2;
PDF_A4_PAGE.offsetY =
  PDF_A4_PAGE.height -
  PDF_A4_PAGE.scale * PDF_A4_PAGE.headerTop -
  PDF_A4_PAGE.headerMargin;

// The printable bottom of the A4 page, expressed in the template's coordinate
// space. The certification sits below the table on the final page, so that
// page's last row stops one certification block earlier.
const a4ToFormY = (y) => (y - PDF_A4_PAGE.offsetY) / PDF_A4_PAGE.scale;
const PDF_TABLE_BOTTOM = a4ToFormY(PDF_A4_PAGE.bottomMargin);
const PDF_CERT_TABLE_BOTTOM =
  PDF_TABLE_BOTTOM + PDF_CERT_GAP + PDF_CERT_HEIGHT;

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

export const leaveRecordYear = (record) => {
  const fromPeriod = /^(\d{4})/.exec(safe(periodOf(record)));
  if (fromPeriod) return fromPeriod[1];
  const fromDate = /^(\d{4})-/.exec(recordDateOf(record));
  return fromDate ? fromDate[1] : "";
};

const yearOf = leaveRecordYear;

// Every year that has at least one leave row, newest first. Used by the Leave
// Record export's year selector.
export function leaveRecordYears(records = []) {
  return [...new Set((records || []).map(yearOf).filter(Boolean))]
    .sort((left, right) => right.localeCompare(left));
}

// The rows that belong to one year, or every row for "all".
export function leaveRecordsForYear(records = [], year = "all") {
  if (!year || year === "all") return records || [];
  const selectedYear = String(year);
  return (records || []).filter((record) => yearOf(record) === selectedYear);
}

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
// in the order they appear, and closes with the year's total. With `year`
// given, only that year's table is returned, but the opening balance still
// counts every earlier year.
export function leaveRecordTables(records = [], year = "all") {
  const groups = new Map();
  for (const record of sortLeaveRecords(records)) {
    const recordYear = yearOf(record);
    if (!groups.has(recordYear)) groups.set(recordYear, []);
    groups.get(recordYear).push(record);
  }

  const selectedYear = year && year !== "all" ? String(year) : null;
  let running = { vl: 0, sl: 0 };
  const tables = [];

  for (const [recordYear, rows] of [...groups.entries()].sort(([left], [right]) =>
    left.localeCompare(right)
  )) {
    const opening = { ...running };
    const entries = rows.map((record) => {
      running = {
        vl: round3(running.vl + balanceDelta(record, "vl")),
        sl: round3(running.sl + balanceDelta(record, "sl")),
      };
      return { record, vlBalance: running.vl, slBalance: running.sl };
    });

    if (!selectedYear || recordYear === selectedYear) {
      tables.push({ year: recordYear, records: rows, entries, opening, closing: { ...running } });
    }
  }

  return tables;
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

// Settings → Auto Fill leave record pair (separate from the Service Record
// pair); editable in the export sidebar before the file is written.
export const LEAVE_RECORD_DEFAULT_SIGNATORY = {
  get name() {
    return getExportDefaults().leaveRecordSignatoryName;
  },
  get position() {
    return getExportDefaults().leaveRecordSignatoryPosition;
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
    label: "Date Prepared",
    group: "Certification",
    type: "date",
  },
  { key: "signatoryName", label: "Prepared By", group: "Certification" },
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

// Date & Action carries only what was entered for the leave itself: the dates
// picked for each particular ("FL/ML November 9, 2025"), the remark and the
// application reference. Nothing is invented from the reporting period, so a
// row without any of them stays blank.
const dateActionParts = (record) => {
  const entryDate = record?.dateTaken || record?.effectiveDate;

  if (isMonetization(record)) {
    const date = entryDate ? [formatDisplayDate(entryDate)] : [];
    // A monetization large enough to need a written reason keeps that reason
    // here, beside its date, instead of in the remarks column.
    return monetizationReasonInAction(record)
      ? [...date, monetizationReasonOf(record)]
      : date;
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

// The reason and the date both belong in Date & Action for a large
// monetization: the remarks column is left blank for those rows so the same
// text never prints twice.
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
    { text: safe(record?.othersDays).trim().toUpperCase(), others: true },
    monetizedType === "SL" ? blank() : { number: numberValue(record?.vlEarned) },
    monetizedType === "SL" ? blank() : absence(record?.vlAbsWithPay),
    monetizedType === "SL" ? blank() : { number: vlBalance },
    monetizedType === "SL" || monetizationReasonInAction(record)
      ? blank()
      : { text: safe(record?.vlAbsWithoutPay).trim() },
    monetizedType === "VL" ? blank() : { number: numberValue(record?.slEarned) },
    monetizedType === "VL" ? blank() : absence(record?.slAbsWithPay),
    monetizedType === "VL" ? blank() : { number: slBalance },
    monetizedType === "VL" || monetizationReasonInAction(record)
      ? blank()
      : { text: safe(record?.slAbsWithoutPay).trim() },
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

const drawCentered = (
  page,
  font,
  text,
  { left, right, y, size = PDF_CELL_SIZE, minSize = 4.8 }
) => {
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


// Walks the year tables onto pages. Row heights stay consistent by default
// (16.04pt). A record row grows only when its Date & Action needs more lines,
// so text stays readable instead of shrinking. No page-fill stretching.
function layoutLeavePages(tables, font) {
  const flat = [];
  tables.forEach((table, index) => {
    flat.push(
      {
        kind: "year",
        year: table.year,
        baseHeight: PDF_YEAR_ROW_HEIGHT,
        gap: index ? PDF_TABLE_GAP : 0,
      },
      {
        kind: "opening",
        balances: table.opening,
        baseHeight: PDF_RECORD_ROW_HEIGHT,
        gap: 0,
      },
      ...table.entries.map((entry) => {
        const lines = dateActionLines(font, entry.record);
        const lineHeight = PDF_CELL_SIZE + 1.4;
        const needed = lines.length > 1 ? lines.length * lineHeight + 3 : PDF_RECORD_ROW_HEIGHT;
        return {
          kind: "record",
          entry,
          lines,
          baseHeight: Math.max(PDF_RECORD_ROW_HEIGHT, needed),
          gap: 0,
        };
      }),
      {
        kind: "total",
        balances: table.closing,
        baseHeight: PDF_RECORD_ROW_HEIGHT,
        gap: 0,
      },
    );
  });

  const usedHeight = (rows) =>
    rows.reduce((sum, row) => sum + row.baseHeight + row.gap, 0);
  const pages = [];
  let current = [];

  for (const row of flat) {
    const next = [...current, current.length ? row : { ...row, gap: 0 }];
    if (current.length && usedHeight(next) > PDF_TABLE_TOP - PDF_CERT_TABLE_BOTTOM) {
      pages.push(current);
      current = [{ ...row, gap: 0 }];
    } else {
      current = next;
    }
  }
  if (current.length) pages.push(current);

  return pages.map((rows) => {
    let cursor = PDF_TABLE_TOP;
    return rows.map((row) => {
      cursor -= row.gap;
      const height = row.baseHeight;
      const laid = { ...row, top: cursor, bottom: cursor - height };
      cursor = laid.bottom;
      return laid;
    });
  });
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

const cellSizeFor = () => PDF_CELL_SIZE;

// Column boundaries kept on the total row; the others are collapsed into the
// label and spacer cells (same layout as the on-screen ledger footer).
const PDF_TOTAL_BOUNDARIES = new Set([0, 9, 10, 13, 14, PDF_COLUMNS.length - 1]);

const drawRecord = (page, font, boldFont, entry, row) => {
  const values = rowValues(entry);
  const y = row.top - (row.top - row.bottom) / 2 - 2.3;
  const size = cellSizeFor(row);
  const actionLines =
    row.lines?.length ? row.lines : dateActionLines(font, entry.record);

  drawCentered(page, font, values[0].text, {
    left: PDF_COLUMNS[0],
    right: PDF_COLUMNS[1],
    y,
    size,
  });

  if (values[1].span === "particulars") {
    mergeParticulars(page, row);
    drawCentered(page, boldFont, values[1].text, {
      left: PDF_COLUMNS[1],
      right: PDF_COLUMNS[7],
      y,
      size: Math.max(7, size),
    });
  } else {
    for (let index = 1; index <= 6; index += 1) {
      drawCentered(page, font, cellText(values[index]), {
        left: PDF_COLUMNS[index],
        right: PDF_COLUMNS[index + 1],
        y,
        size,
      });
    }
  }

  for (let index = 7; index < values.length - 1; index += 1) {
    drawCentered(page, font, cellText(values[index]), {
      left: PDF_COLUMNS[index],
      right: PDF_COLUMNS[index + 1],
      y,
      size,
    });
  }

  if (actionLines.length > 1) {
    const available = row.top - row.bottom - 2;
    const lineHeight = Math.min(PDF_CELL_SIZE + 1.4, available / actionLines.length);
    const lineSize = Math.min(size, lineHeight - 0.6);
    let lineY = row.top - 2 - lineSize;
    for (const line of actionLines) {
      drawCentered(page, font, line, {
        left: PDF_COLUMNS[15],
        right: PDF_COLUMNS[16],
        y: lineY,
        size: lineSize,
      });
      lineY -= lineHeight;
    }
  } else {
    const actionText = actionLines[0] || cellText(values[15]);
    drawCentered(page, font, actionText, {
      left: PDF_COLUMNS[15],
      right: PDF_COLUMNS[16],
      y,
      size,
    });
  }
};

const rowBaseline = (row) => row.top - (row.top - row.bottom) / 2 - 2.3;

// The shaded row's BALANCE line: the balance brought in from earlier years.
const drawOpeningRow = (page, font, boldFont, row) => {
  const y = rowBaseline(row);
  const size = cellSizeFor(row);

  mergeParticulars(page, row);
  drawCentered(page, boldFont, "BALANCE", {
    left: PDF_COLUMNS[1],
    right: PDF_COLUMNS[7],
    y,
    size,
  });
  drawCentered(page, font, numberText(row.balances.vl), {
    left: PDF_COLUMNS[9],
    right: PDF_COLUMNS[10],
    y,
    size,
  });
  drawCentered(page, font, numberText(row.balances.sl), {
    left: PDF_COLUMNS[13],
    right: PDF_COLUMNS[14],
    y,
    size,
  });
};

// The closing line, labelled across the row like the ledger table's footer.
const drawTotalRow = (page, font, boldFont, row) => {
  const y = rowBaseline(row);
  const size = cellSizeFor(row);

  drawCentered(page, boldFont, "TOTAL BALANCE", {
    left: PDF_COLUMNS[0],
    right: PDF_COLUMNS[9],
    y,
    size,
  });
  drawCentered(page, font, numberText(row.balances.vl), {
    left: PDF_COLUMNS[9],
    right: PDF_COLUMNS[10],
    y,
    size,
  });
  drawCentered(page, font, numberText(row.balances.sl), {
    left: PDF_COLUMNS[13],
    right: PDF_COLUMNS[14],
    y,
    size,
  });
};

// The blue is already painted under the table rules by drawRows, so only the
// year itself is written here - painting it again would cover those rules.
const drawYearRow = (page, boldFont, row) => {
  drawCentered(page, boldFont, row.year, {
    left: PDF_COLUMNS[0],
    right: PDF_COLUMNS[1],
    y: row.top - (row.top - row.bottom) / 2 - 2.6,
    size: 8.2,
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
    // The total row collapses its blank runs the way the on-screen footer
    // does: label A:I, VL balance J, spacer K:M, SL balance N, spacer O:P.
    for (const [index, x] of PDF_COLUMNS.entries()) {
      if (row.kind === "total" && !PDF_TOTAL_BOUNDARIES.has(index)) continue;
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
function drawCertification(page, font, boldFont, values, top) {
  const black = rgb(0, 0, 0);
  const size = 7.4;
  const left = PDF_COLUMNS[0];
  const right = PDF_COLUMNS[PDF_COLUMNS.length - 1];

  const dateLabel = "Date Prepared:";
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

  drawCentered(page, font, "Prepared by:", {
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

// The same agency address/contact footer the Personal Information export
// carries on the official letterhead, drawn inside the 1 inch footer margin.
// The first line is three aligned parts: address left, office centre, phone
// right — the way the letterhead lays them out.
const PDF_FOOTER_SIZE = 8.04;
// Use the ledger's own edges, not the page margins: the footer must line up
// with the table above it even though the form's border sits inside the margin.
const PDF_FOOTER_LEFT =
  PDF_A4_PAGE.offsetX + PDF_A4_PAGE.scale * PDF_COLUMNS[0];
const PDF_FOOTER_RIGHT =
  PDF_A4_PAGE.offsetX + PDF_A4_PAGE.scale * PDF_COLUMNS.at(-1);
const a4ToFormX = (x) => (x - PDF_A4_PAGE.offsetX) / PDF_A4_PAGE.scale;

const drawFooter = (page, font) => {
  const size = PDF_FOOTER_SIZE / PDF_A4_PAGE.scale;
  const place = (text, align, y) => {
    const width = font.widthOfTextAtSize(text, PDF_FOOTER_SIZE);
    const maxX = PDF_FOOTER_RIGHT - width;
    const x = Math.min(
      maxX,
      Math.max(
        PDF_FOOTER_LEFT,
        align === "center"
          ? (PDF_FOOTER_LEFT + PDF_FOOTER_RIGHT - width) / 2
          : align === "right"
            ? maxX
            : PDF_FOOTER_LEFT
      )
    );
    page.drawText(text, {
      x: a4ToFormX(x),
      y: a4ToFormY(y),
      size,
      font,
      color: rgb(0, 0, 0),
    });
  };

  place("A7 Swamp, 3K Building", "left", 47.4);
  place("Regional Director", "center", 47.4);
  place("(074) 661 1481", "right", 47.4);
  place("Betag, La Trinidad, Benguet", "left", 38.28);
};

export async function buildLeaveRecordPDF(
  templateBuffer,
  employee,
  records = [],
  details = null,
  { year = "all" } = {}
) {
  const pdfDoc = await PDFDocument.load(templateBuffer);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const values = { ...createLeaveRecordDetails(employee, records), ...(details || {}) };
  const pageRows = layoutLeavePages(leaveRecordTables(records, year), font);

  // The certification follows the last table, with one gap between them. It
  // only gets a page of its own when the table already reaches the printable
  // bottom and there is no room for the signature block underneath it.
  let certPage = pageRows.length - 1;
  let certTop =
    (pageRows[certPage]?.at(-1)?.bottom ?? PDF_TABLE_TOP) - PDF_CERT_GAP;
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
    drawNames(page, font, employee, values);
    const rows = pageRows[pageIndex];
    if (rows?.length) drawRows(page, font, boldFont, rows);
    drawFooter(page, font);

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

  pdfDoc.getPages().forEach((page) => {
    page.setSize(PDF_A4_PAGE.width, PDF_A4_PAGE.height);
    page.scaleContent(PDF_A4_PAGE.scale, PDF_A4_PAGE.scale);
    page.translateContent(PDF_A4_PAGE.offsetX, PDF_A4_PAGE.offsetY);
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
function balanceRowXml(
  rowNumber,
  label,
  balances,
  styles,
  centeredStyle = null,
  labelStyle = null,
  merges = null
) {
  const labelColumn = centeredStyle !== null ? "B" : "A";
  const labelFormat = centeredStyle ?? labelStyle;

  // The total row collapses its blank runs like the on-screen footer:
  // label A:I, VL balance J, spacer K:M, SL balance N, spacer O:P.
  if (merges && labelFormat !== null && labelColumn === "A") {
    merges.push(`A${rowNumber}:I${rowNumber}`);
    merges.push(`K${rowNumber}:M${rowNumber}`);
    merges.push(`O${rowNumber}:P${rowNumber}`);
  }
  const cells = XLSX_COLUMNS.map((column, index) => {
    let value = "";
    if (column === labelColumn) value = label;
    if (index === 9) value = balances.vl;
    if (index === 13) value = balances.sl;
    const style =
      column === labelColumn && labelFormat !== null
        ? labelFormat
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

export function leaveRecordRowCount(records = [], year = "all") {
  // Year row, BALANCE line, the entries, then the year's total.
  return leaveRecordTables(records, year).reduce(
    (total, table) => total + 3 + table.entries.length,
    0
  );
}

export async function buildLeaveRecordXLSX(
  templateBuffer,
  employee,
  records = [],
  details = null,
  { year = "all" } = {}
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
  const centeredTotal = addCenteredStyle(nextStyles, Number(dataStyles.A ?? 0));
  if (centeredTotal.index !== null) nextStyles = centeredTotal.xml;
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

  for (const table of leaveRecordTables(records, year)) {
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
      balanceRowXml(
        rowNumber,
        "TOTAL BALANCE",
        table.closing,
        dataStyles,
        null,
        centeredTotal.index,
        merges
      )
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
          recordCell(`A${certRow}`, "0", "Date Prepared:"),
          recordCell(`D${certRow}`, "0", formatDisplayDate(values.certificationDate)),
          recordCell(`${SIGNATORY_FIRST_COLUMN}${certRow}`, "0", "Prepared by:"),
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
  { save = true, templateBytes = null, details = null, year = "all" } = {}
) {
  if (!employee) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }

  try {
    const buffer = templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_PDF_TEMPLATE));
    const blob = await buildLeaveRecordPDF(buffer, employee, records, details, { year });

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
  { templateBytes = null, details = null, year = "all" } = {}
) {
  if (!employee) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }

  try {
    const buffer = templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_XLSX_TEMPLATE));
    const built = await buildLeaveRecordXLSX(buffer, employee, records, details, { year });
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
  { templateBytes = null, details = null, year = "all" } = {}
) {
  const buffer = templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_XLSX_TEMPLATE));
  const built = await buildLeaveRecordXLSX(buffer, employee, records, details, { year });
  const workbook = XLSX.read(built, { type: "array" });
  const name = workbook.SheetNames[0];
  const sheet = workbook.Sheets[name];
  const all = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    blankrows: true,
    defval: "",
  });
  // The certification block closes the sheet, under the last table.
  const end = 13 + leaveRecordRowCount(records, year) + 5;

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
