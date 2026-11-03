import JSZip from "jszip";
import { formatEmployeeName } from "./display.js";
import { cellXml, fetchTemplateBuffer, forceArial, saveBytes, wrapLines } from "./templateXLSX.js";
import { showError } from "./toast.js";

// Employee Data Only export, built by filling the official template
// (public/templates/employee_data_only_template_xlsx.xlsx): 8 fixed-width
// columns, bold header, freeze row 1, auto-filter, landscape fit-to-width.
// Everything about the look comes from the template — data rows below it are
// written with the template's own styles (B = plantilla column keeps its @
// text number format so identifiers never become scientific notation).

const SHEET_PATH = "xl/worksheets/sheet1.xml";
const STYLES_PATH = "xl/styles.xml";
const TEMPLATE_NAME = "employee_data_only_template_xlsx.xlsx";
export { TEMPLATE_NAME as DATA_ONLY_TEMPLATE_NAME };
const FIRST_ROW = 2;
const LINE_HEIGHT = 15;

// Column → position per template (A No., B plantilla, C–H text).
const COLS = [
  { col: "A", width: 7, style: 2, number: true },
  { col: "B", width: 27, style: 3 },
  { col: "C", width: 28, style: 4 },
  { col: "D", width: 25, style: 4 },
  { col: "E", width: 32, style: 4 },
  { col: "F", width: 32, style: 4 },
  { col: "G", width: 12, style: 2 },
  { col: "H", width: 20, style: 4 },
];

const valuesOf = (employee, seq) => [
  seq,
  employee?.plantilla_item_no ?? "",
  employee?.position_title ?? "",
  formatEmployeeName(employee),
  employee?.operating_unit_name ?? "",
  employee?.place_name ?? "",
  employee?.sex ?? "",
  employee?.employment_status_name ?? "",
];

export function buildEmployeeDataOnlyXLSX(templateBuffer, employees = []) {
  return JSZip.loadAsync(templateBuffer).then(async (zip) => {
    let xml = await zip.file(SHEET_PATH).async("string");

    // Drop the template's blank data rows (keep the header row exactly).
    xml = xml.replace(/<row r="\d+"(?:[^>]*)>[\s\S]*?<\/row>/g, (row) =>
      row.startsWith('<row r="1"') ? row : "",
    );

    const rows = employees.map((employee, idx) => {
      const r = FIRST_ROW + idx;
      const values = valuesOf(employee, idx + 1);
      const lines = Math.max(
        1,
        ...COLS.map(({ width }, c) => wrapLines(String(values[c]), width)),
      );
      const cells = COLS.map(({ col, style, number }, c) =>
        cellXml(`${col}${r}`, style, values[c], { number }),
      ).join("");
      return `<row r="${r}" ht="${lines * LINE_HEIGHT}" customHeight="1">${cells}</row>`;
    });

    xml = xml.replace("</sheetData>", `${rows.join("")}</sheetData>`);

    const lastRow = FIRST_ROW + Math.max(0, employees.length - 1);
    xml = xml
      .replace(/<autoFilter ref="[^"]+"/, `<autoFilter ref="A1:H${lastRow}"`)
      .replace(/<dimension ref="[^"]+"/, `<dimension ref="A1:H${lastRow}"`);

    zip.file(SHEET_PATH, xml);

    const stylesFile = zip.file(STYLES_PATH);
    if (stylesFile) {
      zip.file(STYLES_PATH, forceArial(await stylesFile.async("string")));
    }

    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  });
}

export async function exportEmployeeDataOnlyXLSX(employees = []) {
  if (!employees || employees.length === 0) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }
  try {
    const buffer = await fetchTemplateBuffer(TEMPLATE_NAME);
    const bytes = await buildEmployeeDataOnlyXLSX(buffer, employees);
    const fileName = `employees-data-${stampDate()}.xlsx`;
    saveBytes(bytes, fileName);

    // The written workbook is returned so the audit log can retain the exact
    // file the user received.
    return { bytes, fileName };
  } catch (err) {
    console.error("Employee Data Only XLSX export failed:", err);
    showError("Could not export employee data. Please try again.", {
      key: "export",
    });
    return null;
  }
}

function stampDate() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}
