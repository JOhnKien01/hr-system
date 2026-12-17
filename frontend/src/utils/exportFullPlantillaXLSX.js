import JSZip from "jszip";
import {
  cellXml,
  columnLetter,
  fetchTemplateBuffer,
  forceArial,
  saveBytes,
  wrapLines,
} from "./templateXLSX.js";
import { formatDisplayDate } from "./date.js";
import { formatEmployeeName } from "./display.js";
import { formatTinDisplay } from "./tin.js";
import { maidenNameForExport } from "./employeeExport.js";
import { showError } from "./toast.js";

// Full Plantilla Employee Data export, built by filling the official
// FULL_DATA_INFO.xlsx template: one block per organizational unit, made of a
// unit-code row, a count + unit-name row, then one row per employee under the
// template's own grouped headers (rows 8-10), which are moved up to rows 1-3
// (the blank rows above them are removed). The template carries the column
// widths, fonts, borders and merged headers; the data rows are written here
// from the template's own sample rows (11-13) so the group rows keep their
// look.

export const FULL_PLANTILLA_TEMPLATE_NAME = "FULL_DATA_INFO.xlsx";

const SHEET_PATH = "xl/worksheets/sheet1.xml";
const STYLES_PATH = "xl/styles.xml";
const FIRST_ROW = 6;
const TOTAL_CELL_REF = "B5";
const HEADER_FIRST_ROW = 8;
const HEADER_LAST_ROW = 10;
const HEADER_ROW_SHIFT = 5;
const TEMPLATE_CODE_ROW = 11;
const TEMPLATE_NAME_ROW = 12;
const TEMPLATE_NUMBER_ROW = 13;
const LINE_HEIGHT = 15;

// Column A -> AN, in template order. `width` follows the template's column
// widths so the wrapped row height matches the visible cell.
const DATA_WIDTHS = [
  30.78, // D PLANTILLA ITEM NUMBER
  30.78, // E POSITION TITLE
  30.78, // F SG
  30.78, // G STEP
  30.78, // H CODE
  30.78, // I TYPE
  30.78, // J LEVEL
  30.78, // K P/P/A ATTRIBUTION
  30.78, // L OPERATING UNIT
  30.78, // M PLACE OF ASSIGNMENT
  30.78, // N Full Name
  30.78, // O Last Name
  30.78, // P First Name
  30.78, // Q Middle Name
  30.78, // R Maiden Name
  30.78, // S Sex
  30.78, // T Date of Birth
  30.78, // U Birthplace
  30.78, // V Civil Status
  30.78, // W Citizenship
  30.78, // X TIN
  35.78, // Y Eligibility
  30.78, // Z Original Appointment
  30.78, // AA Last Promotion
  30.78, // AB Employment Status
  30.78, // AC EMAIL ADDRESS
  30.78, // AD MOBILE NUMBER
  30.78, // AE RESIDENTIAL ADDRESS
  15.78, // AF START DATE
  15.78, // AG END DATE
  25.55, // AH TOTAL SUSPENSION IN MONTHS
  15.78, // AI REMARKS
  20.78, // AJ VACATION LEAVE
  20.78, // AK SICK LEAVE
  20.78, // AL FL/ML
  20.78, // AM SPL
  20.78, // AN WELLNESS LEAVE
];

const COLUMN_WIDTHS = [8.89, 20.78, 50.44, ...DATA_WIDTHS];

const COLUMNS = COLUMN_WIDTHS.map((width) => ({ width }));
const COLUMN_COUNT = COLUMNS.length;

// The cell format each template column carries for an employee row (D-AN, from
// the template's cols); column A is the template's bold number cell, and the
// empty B/C cells reuse the template's B/C border format.
const DATA_BASE_STYLES = [
  4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 6, 3, 3, 3, 3, 3, 3, 3, 3, 5, 3, 3,
  5, 3, 3, 5, 3, 3, 34, 5, 8, 8, 8, 8, 8,
];

const daysText = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : String(value);
};

const dateText = (value) => (value ? formatDisplayDate(value) : "");

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
};

// Complete calendar months from start to end, plus the remaining elapsed days
// — the same breakdown the Service Record suspension duration shows.
function durationBreakdown(start, end) {
  const [sy, sm, sd] = String(start).slice(0, 10).split("-").map(Number);
  const [ey, em, ed] = String(end).slice(0, 10).split("-").map(Number);
  if (![sy, sm, sd, ey, em, ed].every(Number.isFinite)) return { months: 0, days: 0 };
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  if (endUtc < startUtc) return { months: 0, days: 0 };

  let months = ey * 12 + em - (sy * 12 + sm);
  const anchor = new Date(startUtc);
  anchor.setUTCMonth(anchor.getUTCMonth() + months);
  if (anchor.getTime() > endUtc) {
    months -= 1;
    anchor.setUTCMonth(anchor.getUTCMonth() + months);
  }
  const days = Math.round((endUtc - anchor.getTime()) / 86400000);
  return { months, days };
}

function formatDuration(months, days) {
  // Extra days roll up into months once they reach 30.
  const totalMonths = months + Math.floor(days / 30);
  const remainingDays = days % 30;
  const parts = [];
  if (totalMonths > 0) {
    parts.push(`${totalMonths} month${totalMonths === 1 ? "" : "s"}`);
  }
  if (remainingDays > 0) {
    parts.push(`${remainingDays} day${remainingDays === 1 ? "" : "s"}`);
  }
  return parts.length ? parts.join(" and ") : "0 days";
}

function suspensionSummary(suspensions = []) {
  const list = Array.isArray(suspensions) ? suspensions.filter(Boolean) : [];
  if (list.length === 0) {
    return { start: "", end: "", remarks: "", months: "" };
  }

  const sorted = [...list].sort((a, b) =>
    String(b.start_date ?? "").localeCompare(String(a.start_date ?? "")),
  );
  const latest = sorted[0];

  let totalMonths = 0;
  let totalDays = 0;
  let counted = false;
  for (const item of list) {
    if (!item.start_date) continue;
    const end = item.end_date || todayKey();
    const { months, days } = durationBreakdown(item.start_date, end);
    totalMonths += months;
    totalDays += days;
    counted = true;
  }
  const months = counted ? formatDuration(totalMonths, totalDays) : "";

  return {
    start: dateText(latest.start_date),
    end: dateText(latest.end_date),
    remarks: latest.remarks ?? "",
    months,
  };
}

function leaveValues(balances = {}) {
  return [
    daysText(balances?.vl),
    daysText(balances?.sl),
    daysText(balances?.flMl),
    daysText(balances?.spl),
    daysText(balances?.wl),
  ];
}

const normalizeUnitCode = (code) => {
  const value = String(code ?? "").trim();
  if (!value) return "";
  return value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
};

// The unit code as the template's 0.0000 number format shows it (44 → 44.0000).
export function organizationalUnitCodeText(code) {
  const value = normalizeUnitCode(code);
  if (!value) return "";
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(4) : value;
}

// "44 Cordillera Administrative Region (DOTr - CAR)" — the unit number and
// name on one line.
export function organizationalUnitLabel(employee = {}) {
  const code = normalizeUnitCode(employee.organizational_unit_code ?? employee.unit_code);
  const name = String(employee.organizational_unit_name ?? employee.unit_name ?? "").trim();
  if (code && name) return `${code} ${name}`;
  if (name) return name;
  if (code) return code;
  return "Unassigned";
}

// Splits the employees into organizational-unit groups ordered by unit code,
// keeping the caller's employee order inside each group.
export function fullPlantillaGroups(employees = []) {
  const groups = new Map();

  employees.forEach((employee) => {
    const code = normalizeUnitCode(employee?.organizational_unit_code ?? employee?.unit_code);
    const name = String(employee?.organizational_unit_name ?? employee?.unit_name ?? "").trim();
    const key = `${code}\u0001${name}`;

    if (!groups.has(key)) {
      groups.set(key, {
        code,
        name,
        label: organizationalUnitLabel(employee),
        entries: [],
      });
    }
    groups.get(key).entries.push({ employee });
  });

  return [...groups.values()].sort((a, b) => {
    if (!a.code !== !b.code) return a.code ? -1 : 1;
    const byCode = a.code.localeCompare(b.code, undefined, { numeric: true });
    if (byCode) return byCode;
    return a.name.localeCompare(b.name);
  });
}

// One row of the template (columns A-AN): the number within the unit group,
// blank TOTAL / OFFICE / DIVISION cells, then the 37 plantilla values.
export function fullPlantillaRowValues(employee, position, related = {}) {
  const id = employee.employee_id;
  const suspensions =
    related.suspensions?.[id] ?? employee.suspension ?? [];
  const summary = suspensionSummary(suspensions);
  const balances = related.leaveBalances?.[id] ?? null;

  return [
    String(position + 1),
    "",
    "",
    employee.plantilla_item_no ?? "",
    employee.position_title ?? "",
    employee.salary_grade ?? "",
    employee.step ?? "",
    employee.area_code ?? "",
    employee.area_type_name ?? "",
    employee.position_level_name ?? "",
    employee.p_pa_attribute ?? "",
    employee.operating_unit_name ?? "",
    employee.place_name ?? "",
    formatEmployeeName(employee) || employee.full_name || "",
    employee.last_name ?? "",
    employee.first_name ?? "",
    employee.middle_name ?? "",
    maidenNameForExport(employee),
    employee.sex ?? "",
    dateText(employee.date_of_birth),
    employee.birthplace ?? "",
    employee.civil_status_code ?? "",
    employee.citizenship_code ?? "",
    formatTinDisplay(employee.tin),
    employee.eligibility ?? "",
    dateText(employee.origin_appointment),
    dateText(employee.last_promotion),
    employee.employment_status_name ?? "",
    employee.email_address ?? "",
    employee.mobile_number ?? "",
    employee.residential_address ?? "",
    summary.start,
    summary.end,
    summary.months === "" ? "" : String(summary.months),
    summary.remarks,
    ...leaveValues(balances),
  ];
}

// Adds a wrapped copy of each used template cell format, so long values wrap
// inside their column instead of being cut by the next populated cell.
function addWrappedStyles(stylesXml, baseIds) {
  const block = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!block) return { xml: stylesXml, map: {} };

  const formats = block[2].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g) ?? [];
  let count = Number(block[1]);
  const map = {};
  const added = [];

  for (const baseId of [...new Set(baseIds)]) {
    const base = formats[Number(baseId)];
    if (!base) continue;
    const attrs = (/<xf\b([^>]*?)(?:\/>|>)/.exec(base)?.[1] ?? "")
      .replace(/\sapplyAlignment="[^"]*"/, "")
      .replace(/\/\s*$/, "");
    const inner = /<xf\b[^>]*>([\s\S]*?)<\/xf>/.exec(base)?.[1] ?? "";
    const align = /<alignment\b[^>]*\/>/.exec(inner)?.[0] ?? "<alignment/>";
    const wrappedAlign = align
      .replace(/\s(?:horizontal|vertical|wrapText)="[^"]*"/g, "")
      .replace(
        "<alignment",
        '<alignment wrapText="1" horizontal="center" vertical="center"',
      );

    map[Number(baseId)] = count;
    added.push(`<xf ${attrs} applyAlignment="1">${wrappedAlign}</xf>`);
    count += 1;
  }

  const xml = stylesXml.replace(
    block[0],
    `<cellXfs count="${count}">${block[2]}${added.join("")}</cellXfs>`,
  );
  return { xml, map };
}

// Adds a no-fill copy of each given cell format, so a column loses its
// template fill colour (the TOTAL SUSPENSION IN MONTHS column).
function addNoFillStyles(stylesXml, baseIds) {
  const block = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!block) return { xml: stylesXml, map: {} };

  const formats = block[2].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g) ?? [];
  let count = Number(block[1]);
  const map = {};
  const added = [];

  for (const baseId of [...new Set(baseIds)]) {
    if (baseId === undefined || baseId === null) continue;
    const base = formats[Number(baseId)];
    if (!base) continue;
    map[Number(baseId)] = count;
    added.push(
      base
        .replace(/\sfillId="\d+"/, ' fillId="0"')
        .replace(/\sapplyFill="[^"]*"/, ""),
    );
    count += 1;
  }

  const xml = stylesXml.replace(
    block[0],
    `<cellXfs count="${count}">${block[2]}${added.join("")}</cellXfs>`,
  );
  return { xml, map };
}

// Style id of every cell in one template row, keyed by column letter.
function rowCellStyles(xml, rowNumber) {
  const row = new RegExp(
    `<row\\b[^>]*\\br="${rowNumber}"[^>]*>([\\s\\S]*?)<\\/row>`,
  ).exec(xml);
  const map = {};
  if (!row) return map;
  for (const cell of row[1].matchAll(/<c\b[^>]*\br="([A-Z]+)\d+"[^>]*>/g)) {
    const style = /\bs="(\d+)"/.exec(cell[0]);
    if (style) map[cell[1]] = Number(style[1]);
  }
  return map;
}

const numberCell = (ref, style, value) =>
  `<c r="${ref}" s="${style}" t="n"><v>${Number(value)}</v></c>`;

// The unit-code cell uses the template's 0.0000 number format, so a numeric
// code is written as a number (44 → 44.0000) and anything else as text.
function unitCodeCell(ref, style, code) {
  const value = normalizeUnitCode(code);
  if (!value) return `<c r="${ref}" s="${style}"/>`;
  if (Number.isFinite(Number(value))) return numberCell(ref, style, Number(value));
  return cellXml(ref, style, value);
}

export async function buildFullPlantillaXLSX(
  templateBuffer,
  employees = [],
  related = {},
) {
  const zip = await JSZip.loadAsync(templateBuffer);
  let xml = await zip.file(SHEET_PATH).async("string");

  // The template's own sample group rows (11-13) give the styles of the unit
  // code row, the count + unit name row and the number column.
  const codeStyles = rowCellStyles(xml, TEMPLATE_CODE_ROW);
  const nameStyles = rowCellStyles(xml, TEMPLATE_NAME_ROW);
  const numberStyle = rowCellStyles(xml, TEMPLATE_NUMBER_ROW).A ?? 47;
  const employeeBaseStyles = [numberStyle, 4, 4, ...DATA_BASE_STYLES];
  // Column AH (index 33) is TOTAL SUSPENSION IN MONTHS; its fill is removed
  // from the group and employee rows (the header keeps the template colour).
  const AH_COLUMN = 33;
  const codeAhStyle = codeStyles.AH ?? 3;
  const nameAhStyle = nameStyles.AH ?? 53;

  const nameStyleC = nameStyles.C ?? 52;
  const stylesFile = zip.file(STYLES_PATH);
  const stylesXml = stylesFile ? await stylesFile.async("string") : "";
  let wrappedMap = {};
  let noFillMap = {};
  if (stylesXml) {
    const wrapped = addWrappedStyles(stylesXml, [...employeeBaseStyles, nameStyleC]);
    wrappedMap = wrapped.map;
    const ahDataStyle = wrappedMap[employeeBaseStyles[AH_COLUMN]] ?? employeeBaseStyles[AH_COLUMN];
    const plain = addNoFillStyles(wrapped.xml, [
      codeAhStyle,
      nameAhStyle,
      ahDataStyle,
    ]);
    noFillMap = plain.map;
    if (stylesFile) {
      zip.file(STYLES_PATH, forceArial(plain.xml));
    }
  }

  // Keep only the template's header rows (8-10) and move them to rows 1-3,
  // dropping the blank rows above the header and the sample data rows.
  xml = xml.replace(
    /<row\b([^>]*)>([\s\S]*?)<\/row>/g,
    (row, attrs, body) => {
      const rowNum = Number(/\br="(\d+)"/.exec(attrs)?.[1]);
      if (rowNum < HEADER_FIRST_ROW || rowNum > HEADER_LAST_ROW) return "";
      const newRow = rowNum - HEADER_ROW_SHIFT;
      const newAttrs = attrs.replace(/\br="\d+"/, `r="${newRow}"`);
      const newBody = body.replace(/<c\b[^>]*>/g, (cell) =>
        cell.replace(/\br="([A-Z]+)\d+"/, (_, col) => `r="${col}${newRow}"`),
      );
      return `<row${newAttrs}>${newBody}</row>`;
    },
  );
  xml = xml.replace(/<mergeCell ref="([^"]+)"\/>/g, (_, ref) => {
    const shifted = ref.replace(
      /([A-Z]+)(\d+)/g,
      (_, col, n) => `${col}${Number(n) - HEADER_ROW_SHIFT}`,
    );
    return `<mergeCell ref="${shifted}"/>`;
  });
  xml = xml
    .replace(/topLeftCell="[^"]*"/, 'topLeftCell="A1"')
    .replace(/<selection[^>]*\/>/, '<selection activeCell="A6" sqref="A6"/>');

  // The TOTAL cell above the table carries the count of the exported rows.
  xml = xml.replace(
    new RegExp(`(<c r="${TOTAL_CELL_REF}"[^>]*>)[\\s\\S]*?(<\\/c>)`),
    `$1<v>${employees.length}</v>$2`,
  );

  const rows = [];
  let rowNumber = FIRST_ROW;

  for (const group of fullPlantillaGroups(employees)) {
    // Unit-code row: the code sits in the OFFICE / DIVISION column.
    const codeRow = rowNumber;
    rowNumber += 1;
    const codeCells = COLUMNS.map((_, col) => {
      const letter = columnLetter(col);
      const ref = `${letter}${codeRow}`;
      const fallback = col === 0 ? 47 : col === 1 ? 48 : col === 2 ? 50 : 3;
      let style = codeStyles[letter] ?? fallback;
      if (col === AH_COLUMN) style = noFillMap[style] ?? style;
      return col === 2
        ? unitCodeCell(ref, style, group.code)
        : `<c r="${ref}" s="${style}"/>`;
    }).join("");
    rows.push(
      `<row r="${codeRow}" spans="1:${COLUMN_COUNT}" x14ac:dyDescent="0.25">${codeCells}</row>`,
    );

    // Count + unit-name row: the unit's employee count under TOTAL and the
    // unit name under OFFICE / DIVISION. The name cell wraps and the row
    // height follows the wrapped lines, so a long unit name is fully shown.
    const groupName = group.name || group.label;
    const nameRow = rowNumber;
    rowNumber += 1;
    const nameLines = Math.max(
      1,
      wrapLines(groupName, Math.round(COLUMN_WIDTHS[2] * 0.9)),
    );
    const nameCells = COLUMNS.map((_, col) => {
      const letter = columnLetter(col);
      const ref = `${letter}${nameRow}`;
      const fallback = col === 0 ? 51 : col === 1 ? 62 : col === 2 ? 52 : 53;
      let style = nameStyles[letter] ?? fallback;
      if (col === AH_COLUMN) style = noFillMap[style] ?? style;
      if (col === 1) return numberCell(ref, style, group.entries.length);
      if (col === 2) {
        const wrapped = wrappedMap[nameStyleC] ?? style;
        return cellXml(ref, wrapped, groupName);
      }
      return `<c r="${ref}" s="${style}"/>`;
    }).join("");
    rows.push(
      `<row r="${nameRow}" spans="1:${COLUMN_COUNT}" ht="${nameLines * LINE_HEIGHT}" customHeight="1" x14ac:dyDescent="0.25">${nameCells}</row>`,
    );

    let position = 0;
    for (const { employee } of group.entries) {
      const r = rowNumber;
      rowNumber += 1;
      const values = fullPlantillaRowValues(employee, position, related);
      position += 1;
      const lines = Math.max(
        1,
        ...COLUMNS.map(({ width }, col) =>
          wrapLines(String(values[col] ?? ""), Math.round(width * 0.9)),
        ),
      );

      const cells = COLUMNS.map((_, col) => {
        const base = employeeBaseStyles[col];
        let style = wrappedMap[base] ?? base;
        if (col === AH_COLUMN) style = noFillMap[style] ?? style;
        const ref = `${columnLetter(col)}${r}`;
        return cellXml(ref, style, values[col] ?? "");
      }).join("");

      rows.push(
        `<row r="${r}" spans="1:${COLUMN_COUNT}" ht="${lines * LINE_HEIGHT}" customHeight="0" x14ac:dyDescent="0.25">${cells}</row>`,
      );
    }
  }

  xml = xml.replace("</sheetData>", `${rows.join("")}</sheetData>`);

  const lastRow = rowNumber - 1;
  xml = xml.replace(
    /<dimension ref="[^"]+"/,
    `<dimension ref="A1:AN${Math.max(FIRST_ROW, lastRow)}"`,
  );

  zip.file(SHEET_PATH, xml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function exportFullPlantillaXLSX(employees = [], related = {}) {
  if (!employees || employees.length === 0) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }
  try {
    const buffer =
      related.templateBytes ??
      (await fetchTemplateBuffer(FULL_PLANTILLA_TEMPLATE_NAME));
    const bytes = await buildFullPlantillaXLSX(buffer, employees, related);
    const fileName = `full-plantilla-employee-data-${stampDate()}.xlsx`;
    saveBytes(bytes, fileName);
    return { bytes, fileName };
  } catch (error) {
    console.error("Full Plantilla Employee Data XLSX export failed:", error);
    showError("Could not export full employee data. Please try again.", {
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
