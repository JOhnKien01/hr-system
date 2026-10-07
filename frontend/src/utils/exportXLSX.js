import * as XLSX from "xlsx";
import { formatEmployeeName } from "./display";

const HEADER_BG = "1A3C6E";
const HEADER_FG = "FFFFFF";
const SUBHEADER_BG = "D6E4F0";
const SUBHEADER_FG = "1A3C6E";
const ZEBRA_ODD = "F4F6FA";
const BORDER_COLOR = "CCD0E0";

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
]);

function cellForField(employee, field) {
  const raw = field.get ? field.get(employee) : employee?.[field.key];
  if (raw === null || raw === undefined || raw === "") return textCell("");
  const key = field.key;
  if (IDENTIFIER_KEYS.has(key)) return identifierCell(raw);
  if (typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw) && key !== "plantilla_year" && key !== "step")) {
    return identifierCell(raw);
  }
  return textCell(String(raw));
}

const FULL_DETAILS_COLUMNS = [
  { key: "__seq__", label: "No.", width: { min: 5, max: 7 } },
  { key: "operating_unit_name", label: "OFFICE / AREA", section: "ASSIGNMENT" },
  { key: "plantilla_item_no", label: "PLANTILLA ITEM NUMBER", section: "POSITION", isIdentifier: true },
  { key: "position_title", label: "POSITION TITLE", section: "POSITION" },
  { key: "salary_grade", label: "SG", section: "POSITION" },
  { key: "step", label: "STEP", section: "POSITION" },
  { key: "position_code", label: "CODE", section: "POSITION", isIdentifier: true },
  { key: "employment_type", label: "TYPE", section: "POSITION" },
  { key: "position_level_name", label: "LEVEL", section: "POSITION" },
  { key: "p_pa_attribute", label: "P/A ATTRIBUTE", section: "POSITION" },
  { key: "place_name", label: "PLACE OF ASSIGNMENT", section: "ASSIGNMENT" },
  { key: "full_name", label: "NAME OF INCUMBENT", get: formatEmployeeName, section: "EMPLOYEE" },
  { key: "sex", label: "SEX", section: "EMPLOYEE" },
  { key: "date_of_birth", label: "DATE OF BIRTH", section: "EMPLOYEE" },
  { key: "tin", label: "TIN", section: "EMPLOYEE", isIdentifier: true },
  { key: "origin_appointment", label: "DATE OF ORIGINAL APPOINTMENT", section: "EMPLOYMENT" },
  { key: "last_promotion", label: "DATE OF LAST PROMOTION", section: "EMPLOYMENT" },
  { key: "employment_status_name", label: "STATUS", section: "EMPLOYMENT" },
  { key: "eligibility", label: "ELIGIBILITY", section: "EMPLOYMENT" },
];

function buildSheetData(employees) {
  const sectionLabels = FULL_DETAILS_COLUMNS.map((c) => c.section || "");
  const rows = [];

  rows.push(FULL_DETAILS_COLUMNS.map((c) => {
    const cell = textCell(c.label);
    return headerStyle(cell);
  }));

  rows.push(FULL_DETAILS_COLUMNS.map((c, i) => {
    const cell = textCell(sectionLabels[i] || "");
    if (sectionLabels[i]) return subHeaderStyle(cell);
    return headerStyle(cell);
  }));

  employees.forEach((employee, idx) => {
    const row = FULL_DETAILS_COLUMNS.map((c) => cellForField(employee, c));
    row[0] = textCell(idx + 1);
    rows.push(row.map((cell) => zebraStyle(cell, idx % 2 === 0)));
  });

  return rows;
}

function computeColumnWidths(rows, columns) {
  const colCount = rows[0].length;
  const widths = new Array(colCount).fill(0);

  for (let c = 0; c < colCount; c++) {
    let maxLen = columns[c].label.length;
    for (let r = 0; r < rows.length; r++) {
      const val = String(rows[r][c]?.v ?? "");
      const lines = val.split("\n");
      for (const line of lines) {
        if (line.length > maxLen) maxLen = line.length;
      }
    }
    const min = columns[c].width?.min ?? 8;
    const max = columns[c].width?.max ?? 45;
    widths[c] = Math.max(min, Math.min(max, maxLen + 2));
  }
  return widths;
}

function autoSizeRows(ws, rows, colWidths) {
  const rowCount = rows.length;
  for (let r = 0; r < rowCount; r++) {
    let maxLines = 1;
    for (let c = 0; c < colWidths.length; c++) {
      const cell = ws[XLSX.utils.encode_cell({ c, r })];
      if (!cell || !cell.v) continue;
      const val = String(cell.v);
      const width = colWidths[c] * 7;
      const charsPerLine = Math.max(1, Math.floor(width / 7));
      const lines = val.length / charsPerLine;
      if (lines > maxLines) maxLines = lines;
    }
    const height = Math.min(200, Math.max(15, maxLines * 15 + 4));
    ws["!rows"] = ws["!rows"] || [];
    ws["!rows"][r] = { hpt: height };
  }
}

function exportFullDetailsXLSX(employees = [], { fileName } = {}) {
  if (!employees || employees.length === 0) {
    alert("No employee data available for export.");
    return;
  }

  const wb = XLSX.utils.book_new();
  const sheetData = buildSheetData(employees);

  if (!sheetData || sheetData.length === 0) {
    alert("Failed to generate export data.");
    return;
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetData, { cellStyles: true });

  if (!ws || Object.keys(ws).length === 0) {
    alert("Failed to create worksheet.");
    return;
  }

  const columns = FULL_DETAILS_COLUMNS;
  const colWidths = computeColumnWidths(sheetData, columns);
  ws["!cols"] = colWidths.map((w) => ({ wch: w }));

  autoSizeRows(ws, sheetData, colWidths);

  const headerRowCount = 2;
  const dataRowCount = employees.length;
  ws["!freeze"] = { xSplit: 1, ySplit: headerRowCount };

  const lastCol = columnLetter(columns.length - 1);
  const lastRow = headerRowCount + dataRowCount;
  ws["!autofilter"] = { ref: `A${headerRowCount}:${lastCol}${lastRow}` };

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

  const printRows = Math.min(9999, headerRowCount + dataRowCount);
  ws["!print"] = { printArea: `A1:${lastCol}${printRows}`, repeatRows: `1:${headerRowCount}` };

  XLSX.utils.book_append_sheet(wb, ws, "Employee Full Details");

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    alert("Failed to append worksheet to workbook.");
    return;
  }

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const defaultName = `employees-full-details-${stamp}.xlsx`;
  XLSX.writeFile(wb, fileName || defaultName, { bookType: "xlsx" });
}

const CORE_COLUMNS = [
  { key: "__seq__", label: "No.", width: { min: 4, max: 6 } },
  { key: "plantilla_item_no", label: "PLANTILLA ITEM NUMBER", isIdentifier: true },
  { key: "position_title", label: "POSITION TITLE" },
  { key: "full_name", label: "EMPLOYEE NAME", get: formatEmployeeName },
  { key: "operating_unit_name", label: "OPERATING UNIT" },
  { key: "place_name", label: "PLACE OF ASSIGNMENT" },
  { key: "sex", label: "SEX" },
  { key: "employment_status_name", label: "STATUS" },
];

function buildCoreSheetData(employees) {
  const headerLabels = CORE_COLUMNS.map((c) => c.label);
  const rows = [headerLabels];

  employees.forEach((employee, idx) => {
    const row = CORE_COLUMNS.map((c) => {
      if (c.key === "__seq__") return textCell(idx + 1);
      const raw = c.get ? c.get(employee) : employee?.[c.key];
      if (raw === null || raw === undefined || raw === "") return textCell("");
      if (c.isIdentifier) return identifierCell(raw);
      return textCell(String(raw));
    });
    rows.push(row);
  });

  return rows;
}

function exportEmployeeDataOnlyXLSX(employees = [], { fileName } = {}) {
  if (!employees || employees.length === 0) {
    alert("No employee data available for export.");
    return;
  }

  const wb = XLSX.utils.book_new();
  const sheetData = buildCoreSheetData(employees);

  if (!sheetData || sheetData.length === 0) {
    alert("Failed to generate export data.");
    return;
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetData, { cellStyles: true });

  if (!ws || Object.keys(ws).length === 0) {
    alert("Failed to create worksheet.");
    return;
  }

  const colWidths = CORE_COLUMNS.map((c) => ({
    wch: Math.max(c.width?.min ?? 8, Math.min(c.width?.max ?? 40, c.label.length + 4)),
  }));
  ws["!cols"] = colWidths;

  const rowCount = sheetData.length;
  for (let r = 0; r < rowCount; r++) {
    ws["!rows"] = ws["!rows"] || [];
    ws["!rows"][r] = { hpt: 18 };
  }

  ws["!freeze"] = { xSplit: 1, ySplit: 1 };
  const lastCol = columnLetter(CORE_COLUMNS.length - 1);
  ws["!autofilter"] = { ref: `A1:${lastCol}${rowCount}` };

  const pageSetup = {
    orientation: "landscape",
    fitToWidth: 1,
    paperSize: 9,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5 },
    horizontalCentered: true,
  };
  ws["!margins"] = pageSetup.margins;
  ws["!pageSetup"] = pageSetup;

  XLSX.utils.book_append_sheet(wb, ws, "Employee Data");

  if (!wb.SheetNames || wb.SheetNames.length === 0) {
    alert("Failed to append worksheet to workbook.");
    return;
  }

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const defaultName = `employees-data-${stamp}.xlsx`;
  XLSX.writeFile(wb, fileName || defaultName, { bookType: "xlsx" });
}

export { exportFullDetailsXLSX, exportEmployeeDataOnlyXLSX };
