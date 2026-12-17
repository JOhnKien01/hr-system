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
// FULL_DATA_INFO.xlsx template: one row per employee under the template's
// own grouped headers (rows 8-10). The template carries the column widths,
// fonts, borders and merged headers; only the data rows (from row 11 down)
// are written here.

export const FULL_PLANTILLA_TEMPLATE_NAME = "FULL_DATA_INFO.xlsx";

const SHEET_PATH = "xl/worksheets/sheet1.xml";
const STYLES_PATH = "xl/styles.xml";
const FIRST_ROW = 11;
const LINE_HEIGHT = 15;

// Column A → AL, in template order. `width` follows the template's column
// widths so the wrapped row height matches the visible cell.
const COLUMNS = [
  { width: 20.78 }, // A NUMBER
  { width: 30.78 }, // B PLANTILLA ITEM NUMBER
  { width: 30.78 }, // C POSITION TITLE
  { width: 30.78 }, // D SG
  { width: 30.78 }, // E STEP
  { width: 30.78 }, // F CODE
  { width: 30.78 }, // G TYPE
  { width: 30.78 }, // H LEVEL
  { width: 30.78 }, // I P/P/A ATTRIBUTION
  { width: 30.78 }, // J OPERATING UNIT
  { width: 30.78 }, // K PLACE OF ASSIGNMENT
  { width: 30.78 }, // L Full Name
  { width: 30.78 }, // M Last Name
  { width: 30.78 }, // N First Name
  { width: 30.78 }, // O Middle Name
  { width: 30.78 }, // P Maiden Name
  { width: 30.78 }, // Q Sex
  { width: 30.78 }, // R Date of Birth
  { width: 30.78 }, // S Birthplace
  { width: 30.78 }, // T Civil Status
  { width: 30.78 }, // U Citizenship
  { width: 30.78 }, // V TIN
  { width: 30.78 }, // W Eligibility
  { width: 30.78 }, // X Original Appointment
  { width: 30.78 }, // Y Last Promotion
  { width: 30.78 }, // Z Employment Status
  { width: 30.78 }, // AA EMAIL ADDRESS
  { width: 30.78 }, // AB MOBILE NUMBER
  { width: 30.78 }, // AC RESIDENTIAL ADDRESS
  { width: 15.78 }, // AD START DATE
  { width: 15.78 }, // AE END DATE
  { width: 25.55 }, // AF TOTAL SUSPENSION IN MONTHS
  { width: 15.78 }, // AG REMARKS
  { width: 20.78 }, // AH VACATION LEAVE
  { width: 20.78 }, // AI SICK LEAVE
  { width: 20.78 }, // AJ FL/ML
  { width: 20.78 }, // AK SPL
  { width: 20.78 }, // AL WELLNESS LEAVE
];

// The cell format each template column carries (from the template's cols).
const BASE_STYLES = [
  3, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 6, 3, 3, 3, 3, 3, 3, 3, 3, 5, 3, 3,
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

export function fullPlantillaRowValues(employee, index, related = {}) {
  const id = employee.employee_id;
  const suspensions =
    related.suspensions?.[id] ?? employee.suspension ?? [];
  const summary = suspensionSummary(suspensions);
  const balances = related.leaveBalances?.[id] ?? null;

  return [
    String(index + 1),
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

export async function buildFullPlantillaXLSX(
  templateBuffer,
  employees = [],
  related = {},
) {
  const zip = await JSZip.loadAsync(templateBuffer);
  let xml = await zip.file(SHEET_PATH).async("string");

  const stylesFile = zip.file(STYLES_PATH);
  const stylesXml = stylesFile ? await stylesFile.async("string") : "";
  const wrapped = stylesXml ? addWrappedStyles(stylesXml, BASE_STYLES) : { xml: "", map: {} };
  if (stylesFile && wrapped.xml) {
    zip.file(STYLES_PATH, forceArial(wrapped.xml));
  }

  // Drop the template's blank sample data row(s); rows 1-10 are the header.
  xml = xml.replace(/<row r="(\d+)"[\s\S]*?<\/row>/g, (row, rowNum) =>
    Number(rowNum) >= FIRST_ROW ? "" : row,
  );

  const rows = employees.map((employee, index) => {
    const r = FIRST_ROW + index;
    const values = fullPlantillaRowValues(employee, index, related);
    const lines = Math.max(
      1,
      ...COLUMNS.map(({ width }, col) =>
        wrapLines(String(values[col] ?? ""), Math.round(width * 0.9)),
      ),
    );

    const cells = COLUMNS.map((_, col) => {
      const style = wrapped.map[BASE_STYLES[col]] ?? BASE_STYLES[col];
      const ref = `${columnLetter(col)}${r}`;
      return cellXml(ref, style, values[col] ?? "");
    }).join("");

    return `<row r="${r}" spans="1:38" ht="${lines * LINE_HEIGHT}" customHeight="0" x14ac:dyDescent="0.25">${cells}</row>`;
  });

  xml = xml.replace("</sheetData>", `${rows.join("")}</sheetData>`);

  const lastRow = FIRST_ROW + Math.max(0, employees.length - 1);
  xml = xml.replace(
    /<dimension ref="[^"]+"/,
    `<dimension ref="A1:AL${Math.max(FIRST_ROW, lastRow)}"`,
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
