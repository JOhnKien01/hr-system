import * as XLSX from "xlsx";
import { formatEmployeeName } from "./display.js";
import { formatTinDisplay } from "./tin.js";
import { latestSuspension } from "./employeeRecord.js";
import { freezeHeaderPane, saveBytes } from "./templateXLSX.js";
import { showError } from "./toast.js";

const HEADER_BG = "1A3C6E";
const HEADER_FG = "FFFFFF";
const SUBHEADER_BG = "D6E4F0";
const SUBHEADER_FG = "1A3C6E";
const ZEBRA_ODD = "F4F6FA";
const BORDER_COLOR = "CCD0E0";
// Fixed height for wrapped text lines in data rows (Excel won't autofit).
const LINE_HEIGHT = 15;

function columnLetter(idx) {
  let out = "";
  while (idx >= 0) {
    out = String.fromCharCode(65 + (idx % 26)) + out;
    idx = Math.floor(idx / 26) - 1;
  }
  return out;
}

function styleCell(cell, overrides = {}) {
  const base = {
    font: { name: "Calibri", sz: 10, bold: false, color: { rgb: "141F38" } },
    alignment: { vertical: "center", wrapText: true },
    border: {
      top: { style: "thin", color: { rgb: BORDER_COLOR } },
      bottom: { style: "thin", color: { rgb: BORDER_COLOR } },
      left: { style: "thin", color: { rgb: BORDER_COLOR } },
      right: { style: "thin", color: { rgb: BORDER_COLOR } },
    },
    ...overrides,
  };
  cell.s = base;
  return cell;
}

function headerStyle(cell) {
  return styleCell(cell, {
    font: { name: "Calibri", sz: 10, bold: true, color: { rgb: HEADER_FG } },
    fill: { fgColor: { rgb: HEADER_BG }, patternType: "solid" },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
  });
}

function subHeaderStyle(cell) {
  return styleCell(cell, {
    font: { name: "Calibri", sz: 10, bold: true, color: { rgb: SUBHEADER_FG } },
    fill: { fgColor: { rgb: SUBHEADER_BG }, patternType: "solid" },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
  });
}

function zebraStyle(cell, isOdd) {
  return styleCell(cell, {
    fill: isOdd ? { fgColor: { rgb: ZEBRA_ODD }, patternType: "solid" } : undefined,
  });
}

function textCell(value) {
  const cell = { v: value, t: "s" };
  return cell;
}

// Identifiers (TIN, item/plantilla numbers, codes) are forced to text so
// Excel never shows scientific notation or strips leading zeros.
function identifierCell(value) {
  const cell = { v: String(value ?? ""), t: "s", z: "@" };
  return cell;
}

const IDENTIFIER_KEYS = new Set([
  "tin",
  "employee_id",
  "plantilla_item_no",
  "position_code",
  "item_number",
  "area_code",
  "mobile_number",
  "area_type_code",
  "position_level_code",
  "position_level_initial",
  "p_pa_attribute",
  "employment_status_id",
  "official_employment_id",
  "plantilla_id",
  "position_id",
  "operating_unit_id",
  "place_id",
]);

function cellForField(employee, field) {
  const raw = field.get ? field.get(employee) : employee?.[field.key];
  if (raw === null || raw === undefined || raw === "") return textCell("");
  const key = field.key;
  if (field.isIdentifier || IDENTIFIER_KEYS.has(key)) return identifierCell(raw);
  if (typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw) && key !== "plantilla_year" && key !== "step")) {
    return identifierCell(raw);
  }
  return textCell(String(raw));
}

// Full Employee Data: every field the employee API actually returns, grouped
// into the same sections the detail reports use. Widths are FIXED (column
// config, not longest-content autofit); long values wrap.
const SECTION = {
  PERSONAL: "Personal Information",
  EMPLOYMENT: "Employment Information",
  POSITION: "Position Information",
  ASSIGNMENT: "Assignment Information",
  CAREER: "Career / Service Information",
};

export const FULL_DETAILS_COLUMNS = [
  // ── Personal ──────────────────────────────────────────────
  { key: "__seq__", label: "No.", width: 6 },
  { key: "full_name", label: "FULL NAME", width: 26, section: SECTION.PERSONAL, get: formatEmployeeName },
  { key: "last_name", label: "LAST NAME", width: 15, section: SECTION.PERSONAL },
  { key: "first_name", label: "FIRST NAME", width: 15, section: SECTION.PERSONAL },
  { key: "middle_name", label: "MIDDLE NAME", width: 14, section: SECTION.PERSONAL },
  { key: "sex", label: "SEX", width: 8, section: SECTION.PERSONAL },
  { key: "date_of_birth", label: "DATE OF BIRTH", width: 14, section: SECTION.PERSONAL },
  { key: "civil_status_code", label: "CIVIL STATUS", width: 12, section: SECTION.PERSONAL },
  { key: "citizenship_code", label: "CITIZENSHIP", width: 12, section: SECTION.PERSONAL },
  { key: "tin", label: "TIN", width: 15, section: SECTION.PERSONAL, isIdentifier: true, get: (employee) => formatTinDisplay(employee?.tin) },
  { key: "email_address", label: "EMAIL ADDRESS", width: 26, section: SECTION.PERSONAL },
  { key: "mobile_number", label: "MOBILE NUMBER", width: 15, section: SECTION.PERSONAL, isIdentifier: true },
  { key: "residential_address", label: "RESIDENTIAL ADDRESS", width: 30, section: SECTION.PERSONAL },

  // ── Employment (Appointment) ──────────────────────────────
  { key: "employment_type", label: "EMPLOYMENT TYPE", width: 15, section: SECTION.EMPLOYMENT },
  { key: "employment_status_name", label: "EMPLOYMENT STATUS", width: 18, section: SECTION.EMPLOYMENT },
  { key: "employment_status_id", label: "EMPLOYMENT STATUS ID", width: 12, section: SECTION.EMPLOYMENT, isIdentifier: true },
  { key: "official_employment_id", label: "OFFICIAL EMPLOYMENT ID", width: 13, section: SECTION.EMPLOYMENT, isIdentifier: true },
  { key: "eligibility", label: "ELIGIBILITY", width: 22, section: SECTION.EMPLOYMENT },
  { key: "origin_appointment", label: "DATE OF ORIGINAL APPOINTMENT", width: 24, section: SECTION.EMPLOYMENT },
  { key: "salary", label: "MONTHLY SALARY", width: 15, section: SECTION.EMPLOYMENT },
  { key: "step", label: "STEP", width: 6, section: SECTION.EMPLOYMENT },
  { key: "separation_date", label: "SEPARATION DATE", width: 14, section: SECTION.EMPLOYMENT },
  { key: "separation_cause", label: "SEPARATION CAUSE", width: 22, section: SECTION.EMPLOYMENT },

  // ── Position (Plantilla) ──────────────────────────────────
  { key: "position_title", label: "POSITION TITLE", width: 26, section: SECTION.POSITION },
  { key: "position_id", label: "POSITION ID", width: 10, section: SECTION.POSITION, isIdentifier: true },
  { key: "position_code", label: "POSITION CODE", width: 13, section: SECTION.POSITION, isIdentifier: true },
  { key: "plantilla_item_no", label: "PLANTILLA ITEM NUMBER", width: 26, section: SECTION.POSITION, isIdentifier: true },

  { key: "salary_grade", label: "SALARY GRADE", width: 12, section: SECTION.POSITION },
  { key: "position_level_name", label: "POSITION LEVEL", width: 16, section: SECTION.POSITION },
  { key: "position_level_code", label: "POSITION LEVEL CODE", width: 13, section: SECTION.POSITION, isIdentifier: true },
  { key: "designation", label: "DESIGNATION", width: 22, section: SECTION.POSITION },
  { key: "p_pa_attribute", label: "P/A ATTRIBUTE", width: 15, section: SECTION.POSITION },

  // ── Assignment ────────────────────────────────────────────
  { key: "operating_unit_name", label: "OPERATING UNIT", width: 26, section: SECTION.ASSIGNMENT },
  { key: "operating_unit_id", label: "OPERATING UNIT ID", width: 11, section: SECTION.ASSIGNMENT, isIdentifier: true },
  { key: "place_name", label: "PLACE OF ASSIGNMENT", width: 26, section: SECTION.ASSIGNMENT },
  { key: "place_id", label: "PLACE ASSIGNMENT ID", width: 12, section: SECTION.ASSIGNMENT, isIdentifier: true },
  { key: "area_name", label: "AREA", width: 15, section: SECTION.ASSIGNMENT },
  { key: "area_code", label: "AREA CODE", width: 10, section: SECTION.ASSIGNMENT, isIdentifier: true },
  { key: "area_type_name", label: "AREA TYPE", width: 12, section: SECTION.ASSIGNMENT },
  { key: "area_type_code", label: "AREA TYPE CODE", width: 11, section: SECTION.ASSIGNMENT, isIdentifier: true },

  // ── Career / Service ──────────────────────────────────────
  { key: "last_promotion", label: "DATE OF LAST PROMOTION", width: 22, section: SECTION.CAREER },
  { key: "last_promotion_designation", label: "LAST PROMOTION DESIGNATION", width: 24, section: SECTION.CAREER },
  { key: "suspension_start", label: "LATEST SUSPENSION START", width: 20, section: SECTION.CAREER, get: (employee) => latestSuspension(employee)?.start_date ?? "" },
  { key: "suspension_end", label: "LATEST SUSPENSION END", width: 20, section: SECTION.CAREER, get: (employee) => latestSuspension(employee)?.end_date ?? "" },
  { key: "suspension_remarks", label: "LATEST SUSPENSION REMARKS", width: 28, section: SECTION.CAREER, get: (employee) => latestSuspension(employee)?.remarks ?? "" },
];

function buildSheetData(employees) {
  const rows = [];

  rows.push(FULL_DETAILS_COLUMNS.map((c) => headerStyle(textCell(c.label))));

  rows.push(FULL_DETAILS_COLUMNS.map((c) => {
    const cell = textCell(c.section || "");
    return c.section ? subHeaderStyle(cell) : headerStyle(cell);
  }));

  employees.forEach((employee, idx) => {
    const row = FULL_DETAILS_COLUMNS.map((c) => cellForField(employee, c));
    row[0] = textCell(idx + 1);
    rows.push(row.map((cell) => zebraStyle(cell, idx % 2 === 0)));
  });

  return rows;
}

function estimatedLines(value, width) {
  const charsPerLine = Math.max(1, Math.round(width * 0.9));
  let lines = 1;
  let len = 0;
  for (const word of String(value ?? "").split(/\s+/).filter(Boolean)) {
    if (len && len + 1 + word.length <= charsPerLine) {
      len += 1 + word.length;
      continue;
    }
    if (len) lines++;
    lines += Math.floor((word.length - 1) / charsPerLine);
    len = ((word.length - 1) % charsPerLine) + 1;
  }
  return lines;
}

function sizeRows(ws, rows, colCount) {
  const cols = FULL_DETAILS_COLUMNS;
  for (let r = 0; r < rows.length; r++) {
    let maxLines = 1;
    for (let c = 0; c < colCount; c++) {
      const cell = ws[XLSX.utils.encode_cell({ c, r })];
      if (!cell || cell.v === undefined || cell.v === null) continue;
      maxLines = Math.max(maxLines, estimatedLines(cell.v, cols[c].width));
    }
    ws["!rows"] = ws["!rows"] || [];
    const isHeader = r < 2;
    ws["!rows"][r] = { hpt: isHeader ? 32 : Math.max(15, maxLines * LINE_HEIGHT) };
  }
}

// Builds the Full Employee Data workbook — the very bytes the download
// writes, so the file can be checked without a browser.
export function buildFullDetailsXLSX(employees = []) {
  const wb = XLSX.utils.book_new();
  const sheetData = buildSheetData(employees);

  if (!sheetData || sheetData.length === 0) {
    throw new Error("Failed to generate export data.");
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetData, { cellStyles: true });

  if (!ws || Object.keys(ws).length === 0) {
    throw new Error("Failed to create worksheet.");
  }

  // Fixed column widths only — never autofit from content.
  ws["!cols"] = FULL_DETAILS_COLUMNS.map((c) => ({ wch: c.width }));

  sizeRows(ws, sheetData, FULL_DETAILS_COLUMNS.length);

  const lastCol = columnLetter(FULL_DETAILS_COLUMNS.length - 1);
  const lastRow = 2 + employees.length;
  ws["!autofilter"] = { ref: `A1:${lastCol}${lastRow}` };

  const pageSetup = {
    orientation: "landscape",
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
    horizontalCentered: true,
  };
  ws["!margins"] = pageSetup.margins;
  ws["!pageSetup"] = pageSetup;

  ws["!print"] = { printArea: `A1:${lastCol}${lastRow}`, repeatRows: "1:2" };

  XLSX.utils.book_append_sheet(wb, ws, "Employee Full Details");

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    throw new Error("Failed to append worksheet to workbook.");
  }

  // The freeze pane never survives the SheetJS write, so it is injected into
  // the sheet XML afterwards — the file keeps its filters and its frozen
  // header rows.
  return freezeHeaderPane(XLSX.write(wb, { type: "array", bookType: "xlsx" }), {
    rows: 2,
    columns: 1,
  });
}

// A one-sheet table workbook for any column set — the Contract of Service
// page's Data Only and Full Data exports are both tables of this shape.
//
//   { label, width, key?, get?(record, index), identifier?, section? }
//
// A column with `section` groups it under that heading in the second header
// row (the rows the employee workbook uses), and `identifier` keeps values
// such as TINs from being rendered in scientific notation.
//
export function buildTableWorkbook({
  columns = [],
  records = [],
  sheetName = "Sheet 1",
} = {}) {
  if (!columns.length) {
    throw new Error("A table workbook needs at least one column.");
  }

  const rows = [columns.map((column) => headerStyle(textCell(column.label)))];
  const grouped = columns.some((column) => column.section);

  if (grouped) {
    rows.push(
      columns.map((column) =>
        column.section
          ? subHeaderStyle(textCell(column.section))
          : headerStyle(textCell("")),
      ),
    );
  }

  const headerRows = rows.length;

  records.forEach((record, index) => {
    const zebra = index % 2 === 0;

    rows.push(
      columns.map((column) => {
        const raw = column.get ? column.get(record, index) : record?.[column.key];
        const isEmpty =
          raw === null || raw === undefined || String(raw).trim() === "";

        const cell = isEmpty
          ? textCell("")
          : column.identifier
            ? identifierCell(raw)
            : textCell(String(raw));

        return zebraStyle(cell, zebra);
      }),
    );
  });

  const ws = XLSX.utils.aoa_to_sheet(rows, { cellStyles: true });

  // Fixed column widths only — long values wrap inside them.
  ws["!cols"] = columns.map((column) => ({ wch: column.width }));

  // Excel won't autofit wrapped rows on open, so heights come from here.
  for (let r = 0; r < rows.length; r++) {
    let maxLines = 1;

    for (let c = 0; c < columns.length; c++) {
      const cell = ws[XLSX.utils.encode_cell({ c, r })];
      if (!cell || cell.v === undefined || cell.v === null) continue;
      maxLines = Math.max(maxLines, estimatedLines(cell.v, columns[c].width));
    }

    ws["!rows"] = ws["!rows"] || [];
    ws["!rows"][r] = {
      hpt: r < headerRows ? 32 : Math.max(15, maxLines * LINE_HEIGHT),
    };
  }

  const lastCol = columnLetter(columns.length - 1);
  const lastRow = headerRows + records.length;

  ws["!autofilter"] = { ref: `A1:${lastCol}${lastRow}` };

  const margins = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };
  ws["!margins"] = margins;
  ws["!pageSetup"] = {
    orientation: "landscape",
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
    margins,
    horizontalCentered: true,
  };
  ws["!print"] = {
    printArea: `A1:${lastCol}${lastRow}`,
    repeatRows: headerRows === 2 ? "1:2" : "1",
  };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  // The freeze pane never survives the SheetJS write, so it is injected into
  // the sheet XML afterwards — the headers stay frozen while the data scrolls.
  return freezeHeaderPane(XLSX.write(wb, { type: "array", bookType: "xlsx" }), {
    rows: headerRows,
    columns: 1,
  });
}

export function exportFullDetailsXLSX(employees = []) {
  if (!employees || employees.length === 0) {
    showError("No employee data available for export.", { key: "export" });
    return;
  }

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");

  return buildFullDetailsXLSX(employees)
    .then((bytes) => saveBytes(bytes, `employees-full-details-${stamp}.xlsx`))
    .catch((error) => {
      console.error("Full details export failed:", error);
      showError("Unable to export. Please try again.", { key: "export" });
    });
}