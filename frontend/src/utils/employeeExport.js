import * as XLSX from "xlsx";
import JSZip from "jszip";
import { downloadCSVFile, drawReportPDF, savePDFBlob } from "./exportFile.js";
import { mergePDFBlobs } from "./mergePDF.js";
import { exportTemplatePDF, fetchExportTemplateBytes } from "./exportTemplatePDF.js";
import { cellXml, fetchTemplateBuffer, saveBytes } from "./templateXLSX.js";
import { formatEmployeeName } from "./display.js";
import { formatDisplayDate } from "./date.js";
import { formatTinDisplay } from "./tin.js";
import { latestSuspension } from "./employeeRecord.js";
import { exportEmployeeDataOnlyXLSX } from "./exportEmployeeDataOnlyXLSX.js";
import { buildServiceRecordPDF } from "./serviceRecordForm.js";
import { showError } from "./toast.js";

// ─────────────────────────────────────────────────────────────
// FIELD CATALOG — the single source of truth for every flat field the
// employee API exposes (GET /employees and GET /employees/:id both return
// the full joined employeeQuery row). Every export below is derived from
// this list, so a new column only has to be added in one place.
//
//   key         property on the employee row
//   label       CSV header / PDF label
//   get         optional accessor when the value is computed
//   weight      relative table column width (roster PDF)
//   core        included in the compact "Employee Data Only" export
//   forceText   identifier — CSV emits it as text so Excel never turns it
//               into scientific notation or drops leading zeros
//   pdfFormat   value formatter used only in PDFs (CSV stays raw)
//   section     Full Details / Profile group
// ─────────────────────────────────────────────────────────────

const money = (value) => {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  return Number.isNaN(num)
    ? String(value)
    : `PHP ${num.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
};

const displayDate = (value) => {
  if (!value) return "—";
  const str = String(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (match) return `${match[2]}/${match[3]}/${match[1]}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? str : date.toLocaleDateString();
};

export { money, displayDate };

// The TIN is exported in the app's display format (129-687-942-000), the same
// as the screens - the stored digits are only regrouped, never changed.
const tinValue = (employee) => formatTinDisplay(employee?.tin);

const EMPLOYEE_FIELDS = [
  // Personal
  { key: "employee_id", label: "Employee ID", weight: 9, core: true, forceText: true, section: "Personal Information" },
  { key: "full_name", label: "Full Name", weight: 24, core: true, get: formatEmployeeName, section: "Personal Information" },
  { key: "last_name", label: "Last Name", weight: 16, section: "Personal Information" },
  { key: "first_name", label: "First Name", weight: 16, section: "Personal Information" },
  { key: "middle_name", label: "Middle Name", weight: 14, section: "Personal Information" },
  { key: "sex", label: "Sex", weight: 7, core: true, section: "Personal Information" },
  { key: "date_of_birth", label: "Date of Birth", weight: 12, section: "Personal Information", pdfFormat: displayDate },
  { key: "civil_status_code", label: "Civil Status", weight: 10, section: "Personal Information" },
  { key: "citizenship_code", label: "Citizenship", weight: 10, section: "Personal Information" },
  { key: "tin", label: "TIN", weight: 14, forceText: true, get: tinValue, section: "Personal Information" },
  { key: "email_address", label: "Email Address", weight: 20, core: true, section: "Personal Information" },
  { key: "mobile_number", label: "Mobile Number", weight: 13, forceText: true, section: "Personal Information" },
  { key: "residential_address", label: "Residential Address", weight: 28, section: "Personal Information" },

  // Employment
  { key: "employment_type", label: "Employment Type", weight: 13, section: "Employment Information" },
  { key: "employment_status_name", label: "Employment Status", weight: 16, core: true, section: "Employment Information" },
  { key: "employment_status_id", label: "Employment Status ID", weight: 12, forceText: true, section: "Employment Information" },
  { key: "official_employment_id", label: "Official Employment ID", weight: 13, forceText: true, section: "Employment Information" },
  { key: "eligibility", label: "Eligibility", weight: 18, section: "Employment Information" },
  { key: "origin_appointment", label: "Original Appointment", weight: 13, section: "Employment Information", pdfFormat: displayDate },
  { key: "salary", label: "Monthly Salary", weight: 14, core: true, section: "Employment Information", pdfFormat: money },
  { key: "step", label: "Step", weight: 6, section: "Employment Information" },
  { key: "separation_date", label: "Separation Date", weight: 12, section: "Employment Information", pdfFormat: displayDate },
  { key: "separation_cause", label: "Separation Cause", weight: 16, section: "Employment Information" },

  // Position
  { key: "position_title", label: "Position Title", weight: 22, core: true, section: "Position Information" },
  { key: "position_id", label: "Position ID", weight: 10, forceText: true, section: "Position Information" },
  { key: "position_code", label: "Position Code", weight: 12, forceText: true, section: "Position Information" },
  { key: "plantilla_item_no", label: "Plantilla Item No.", weight: 24, core: true, forceText: true, section: "Position Information" },

  { key: "salary_grade", label: "Salary Grade", weight: 9, core: true, section: "Position Information" },
  { key: "position_level_name", label: "Position Level", weight: 14, section: "Position Information" },
  { key: "position_level_code", label: "Position Level Code", weight: 12, forceText: true, section: "Position Information" },
  { key: "designation", label: "Designation", weight: 18, section: "Position Information" },
  { key: "p_pa_attribute", label: "P/A Attribute", weight: 14, section: "Position Information" },

  // Assignment
  { key: "operating_unit_name", label: "Operating Unit", weight: 20, core: true, section: "Assignment Information" },
  { key: "place_name", label: "Place of Assignment", weight: 18, core: true, section: "Assignment Information" },
  { key: "area_name", label: "Area", weight: 14, section: "Assignment Information" },
  { key: "area_code", label: "Area Code", weight: 9, forceText: true, section: "Assignment Information" },
  { key: "operating_unit_id", label: "Operating Unit ID", weight: 11, forceText: true, section: "Assignment Information" },
  { key: "place_id", label: "Place Assignment ID", weight: 12, forceText: true, section: "Assignment Information" },
  { key: "area_type_code", label: "Area Type Code", weight: 11, forceText: true, section: "Assignment Information" },
  { key: "area_type_name", label: "Area Type", weight: 12, section: "Assignment Information" },

  // Career / service
  { key: "last_promotion", label: "Last Promotion", weight: 13, section: "Career / Service Information", pdfFormat: displayDate },
  { key: "suspension_start", label: "Latest Suspension Start", weight: 16, section: "Career / Service Information", pdfFormat: displayDate, get: (employee) => latestSuspension(employee)?.start_date ?? "" },
  { key: "suspension_end", label: "Latest Suspension End", weight: 16, section: "Career / Service Information", pdfFormat: displayDate, get: (employee) => latestSuspension(employee)?.end_date ?? "" },
  { key: "suspension_remarks", label: "Latest Suspension Remarks", weight: 26, section: "Career / Service Information", get: (employee) => latestSuspension(employee)?.remarks ?? "" },
  { key: "last_promotion_designation", label: "Last Promotion Designation", weight: 18, section: "Career / Service Information" },
];

const SECTION_ORDER = [
  "Personal Information",
  "Employment Information",
  "Position Information",
  "Assignment Information",
  "Career / Service Information",
];

export { EMPLOYEE_FIELDS, SECTION_ORDER };

// The employee id is a key, not printed data: every export identifies the
// person by name, so the id is left out of the documents.
const EXPORTED_FIELDS = EMPLOYEE_FIELDS.filter(
  (field) => field.key !== "employee_id",
);

// Employee Data Only — exactly 8 columns matching the template order
// "No." is a generated sequence number (not Employee ID).
const CORE_FIELDS = [
  { key: "__seq__", label: "No.", weight: 8, core: true, get: (row) => row?.__seq__ ?? "" },
  { key: "plantilla_item_no", label: "PLANTILLA ITEM NUMBER", weight: 26, core: true, forceText: true },
  { key: "position_title", label: "POSITION TITLE", weight: 30, core: true },
  { key: "full_name", label: "EMPLOYEE NAME", weight: 24, core: true, get: formatEmployeeName },
  { key: "operating_unit_name", label: "OPERATING UNIT", weight: 26, core: true },
  { key: "place_name", label: "PLACE OF ASSIGNMENT", weight: 28, core: true },
  { key: "sex", label: "SEX", weight: 12, core: true },
  { key: "employment_status_name", label: "STATUS", weight: 16, core: true },
];

// Keys whose values are identifiers — exported as TEXT everywhere so Excel
// never renders them as scientific notation, drops leading zeros, or opens a
// numeric format. Checked in csvCell IN ADDITION to a field's own forceText
// flag, so any field catalog (including PERSONAL_SECTION_FIELDS below) is
// covered automatically without repeating the flag on every entry.
const IDENTIFIER_KEYS = new Set([
  "employee_id",
  "tin",
  "mobile_number",
  "position_code",
  "plantilla_item_no",
  "item_number",
  "area_code",
  "area_type_code",
  "position_level_code",
  "position_level_initial",
  "p_pa_attribute",
  "official_employment_id",
  "employment_status_id",
  "plantilla_id",
  "position_id",
  "operating_unit_id",
  "place_id",
]);

// ─────────────────────────────────────────────────────────────
// VALUE HELPERS
// ─────────────────────────────────────────────────────────────

const valueOf = (employee, field) =>
  field.get ? field.get(employee) : employee?.[field.key];

const rawString = (value) =>
  value === null || value === undefined ? "" : String(value);

const pdfString = (employee, field) => {
  if (field.pdfFormat) return field.pdfFormat(valueOf(employee, field));
  const value = valueOf(employee, field);
  return value === null || value === undefined || value === "" ? "—" : String(value);
};

// CSV cell. Identifiers (TIN, employee ID, item/plantilla numbers, codes)
// are emitted as the Excel text formula `="..."` so a long digit string is
// never displayed as 1.2E+11 / 3.3E+14 or stripped of leading zeros. The
// quoted CSV form round-trips to the literal `="..."` for generic parsers.
// Dates are never leaked as ISO timestamps: a datetime string is normalized
// to the app's MM/DD/YYYY convention while bare YYYY-MM-DD passes through.
// ponytail: Excel-specific helper; if a downstream importer chokes on the
// leading `=`, switch to a real .xlsx writer or prefix a tab instead.
const csvCell = (employee, field) => {
  const raw = rawString(valueOf(employee, field));
  if (raw === "") return raw;
  const value = /T\d{2}:\d{2}/.test(raw) ? displayDate(raw) : raw;
  if (!field.forceText && !IDENTIFIER_KEYS.has(field.key)) return value;
  return `="${value}"`;
};

// The employee record carries the employee's latest suspension as a list (the
// API normalizes it). The flat export fields read the first entry.
export { latestSuspension };

// ─────────────────────────────────────────────────────────────
// REPORT METADATA
// ─────────────────────────────────────────────────────────────

function stampDate() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// File name stem for one employee: "Juan Dela Cruz" → "Juan_Dela_Cruz".
// Every single-employee export names its file after the employee and what
// the document is. The employee id is only a fallback, for records with no
// name on file.
function employeeFileStem(employee) {
  return String(
    [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") ||
      employee?.full_name ||
      `Employee ${employee?.employee_id ?? ""}`,
  )
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "_");
}

// The file names of every single-employee export: the employee's name, what
// the document is, and the export date.
export function profileFileName(employee, ext) {
  return `${employeeFileStem(employee)}_Profile_${stampDate()}.${ext}`;
}

export function personalFileName(employee, ext) {
  return `${employeeFileStem(employee)}_Personal_Information_${stampDate()}.${ext}`;
}

export function serviceRecordFileName(employee, ext) {
  return `${employeeFileStem(employee)}_Service_Records.${ext}`;
}

export function suspensionRecordsFileName(employee, ext) {
  return `${employeeFileStem(employee)}_Suspension_Records_${stampDate()}.${ext}`;
}

const orgLabel =
  typeof window !== "undefined"
    ? localStorage.getItem("hris_org_name") || "HR Audit System"
    : "HR Audit System";

function reportSubtitle() {
  const generatedBy =
    typeof window !== "undefined"
      ? localStorage.getItem("hris_actor_email") || "System"
      : "System";
  return [
    `Organization: ${orgLabel}`,
    `Report Generated: ${new Date().toLocaleString()}`,
    `Generated By: ${generatedBy}`,
  ];
}

// ─────────────────────────────────────────────────────────────
// EMPLOYEE LIST EXPORTS (Employees page)
//
// Two report types, all driven by the field catalog:
//   "full" → section-based Full Details report (every field)
//   "core" → compact roster table (Employee Data Only)
// ─────────────────────────────────────────────────────────────

// The exact filename the list exports write. Exported so the Export Logs
// record names the file the user actually received.
export function employeeListFileName(variant, ext) {
  const stem = variant === "core" ? "employees-data" : "employees-full-details";
  return `${stem}-${stampDate()}.${ext}`;
}

// The CSV content of the list export — the headers and the rows the file
// holds, built in one place so the file and any preview cannot drift apart.
function listFields(variant) {
  return variant === "core" ? CORE_FIELDS : EXPORTED_FIELDS;
}

export function employeeListCsvContent(employees = [], variant = "core") {
  const fields = listFields(variant);

  return {
    headers: fields.map((field) => field.label),
    rows: employees.map((employee, idx) =>
      fields.map((field) =>
        field.key === "__seq__" ? csvCell({ __seq__: idx + 1 }, field) : csvCell(employee, field),
      ),
    ),
  };
}

export function exportEmployeeListCSV(employees = [], variant = "core") {
  if (!employees || employees.length === 0) {
    showError("No employee data available for export.", { key: "export" });
    return;
  }

  const content = employeeListCsvContent(employees, variant);
  downloadCSVFile(employeeListFileName(variant, "csv"), content.headers, content.rows);
}

// Sections for one employee — shared by the Full Details report and the
// single-employee Profile document.
//
// The employee id is not printed: the printed record identifies the person by
// name, and the id stays in the XLSX data export where it is the primary key.
function sectionBlocks(employee) {
  return SECTION_ORDER.map((section) => {
    const fields = EXPORTED_FIELDS.filter((field) => field.section === section);
    return {
      kind: "fields",
      title: section,
      fields: fields.map((field) => ({ label: field.label, value: pdfString(employee, field) })),
    };
  });
}

const employeeName = (employee) =>
  formatEmployeeName(employee) ||
  employee?.full_name ||
  `Employee ${employee?.employee_id ?? ""}`.trim();

export async function exportEmployeeListPDF(
  employees = [],
  variant = "core",
  {
    save = true,
    templateBytes = null,
    serviceRecords = null,
    serviceTemplateBytes = null,
    suspensions = null,
    suspensionTemplateBytes = null,
  } = {},
) {
  if (!employees || employees.length === 0) {
    showError("No employee data available for export.", { key: "export" });
    return;
  }

  if (variant === "core") {
    // Compact roster on the DOTr letterhead — the same template the profile
    // documents use. The tight type keeps all eight columns on one page.
    return exportTemplatePDF({
      blocks: [
        {
          kind: "table",
          title: "Employee Data",
          headers: CORE_FIELDS.map((field) => field.label),
          colWeights: CORE_FIELDS.map((field) => field.weight),
          rows: employees.map((employee, idx) =>
            CORE_FIELDS.map((field) =>
              field.key === "__seq__" ? String(idx + 1) : pdfString(employee, field),
            ),
          ),
        },
      ],
      title: "Employee Roster",
      subject: "Employee Roster",
      fileName: employeeListFileName("core", "pdf"),
      save,
      templateBytes,
      compact: true,
    });
  }

  // Full Details: one employee's complete profile at a time — the same three
  // documents the Employee Profile's "All Data" export joins, in the same
  // order: Personal Information, the official Service Record form, then the
  // Suspension Records document. Each keeps its own layout.
  const fileName = employeeListFileName("full", "pdf");
  const letterhead = templateBytes ?? (await fetchExportTemplateBytes());
  const parts = [];

  for (const employee of employees) {
    const employeeId = employee.employee_id;

    parts.push(
      await exportEmployeePersonalPDF(employee, {
        save: false,
        templateBytes: letterhead,
      }),
    );

    parts.push(
      await exportEmployeeServiceRecordsPDF(
        employee,
        serviceRecords?.[employeeId] ?? [],
        { save: false, templateBytes: serviceTemplateBytes },
      ),
    );

    // The caller supplies the full stored history (the Employees page fetches
    // it); without it, the row's own latest suspension is printed.
    const employeeSuspensions = suspensions
      ? suspensions[employeeId] ?? []
      : employee.suspension ?? [];

    parts.push(
      await exportEmployeeSuspensionRecordsPDF(employee, employeeSuspensions, {
        save: false,
        templateBytes: suspensionTemplateBytes ?? letterhead,
      }),
    );
  }

  const blob = parts.length === 1 ? parts[0] : await mergePDFBlobs(parts);

  if (save) {
    const saved = await savePDFBlob(blob, fileName);
    if (saved === false) return null;
  }

  return blob;
}

// ─────────────────────────────────────────────────────────────
// EMPLOYEE PROFILE EXPORT (single employee)
// ─────────────────────────────────────────────────────────────

const serviceRecordsOf = (related) => related?.serviceRecords || [];
const suspensionsOf = (related) => related?.suspensions || [];

export function exportEmployeeProfilePDF(employee, related = {}) {
  const blocks = sectionBlocks(employee);

  const serviceRecords = serviceRecordsOf(related);
  if (serviceRecords.length) {
    blocks.push({
      kind: "table",
      title: "Service / Employment History",
      headers: [
        "Date From",
        "Date To",
        "Designation",
        "Employment Status",
        "Monthly Salary",
        "Station",
        "Leave Without Pay",
        "Original Appt.",
        "Separation Cause",
      ],
      colWeights: [16, 15, 30, 20, 16, 22, 14, 12, 22],
      rows: serviceRecords.map((record) => [
        displayDate(record.date_from),
        record.date_to ? displayDate(record.date_to) : "Present",
        record.designation || "—",
        record.status || record.employment_status_name || "—",
        money(record.salary),
        record.station || record.station_name || "—",
        record.leave_without_pay || "None",
        Number(record.is_original_appointment) ? "Yes" : "—",
        record.separation_cause || "—",
      ]),
    });
  }

  const suspensions = suspensionsOf(related);
  if (suspensions.length) {
    blocks.push({
      kind: "table",
      title: "Suspension History",
      headers: ["Start Date", "End Date", "Remarks"],
      colWeights: [20, 20, 100],
      rows: suspensions.map((suspension) => [
        displayDate(suspension.start_date),
        suspension.end_date ? displayDate(suspension.end_date) : "—",
        suspension.remarks || "—",
      ]),
    });
  }

  return drawReportPDF({
    fileName: profileFileName(employee, "pdf"),
    title: "Employee Profile",
    subtitle: [employeeName(employee), ...reportSubtitle()],
    meta: [
      `Employee ID: ${pdfString(employee, EMPLOYEE_FIELDS[0])}`,
      `Position: ${pdfString(employee, EMPLOYEE_FIELDS.find((f) => f.key === "position_title"))}`,
      `Employment Status: ${pdfString(employee, EMPLOYEE_FIELDS.find((f) => f.key === "employment_status_name"))}`,
    ],
    organization: orgLabel,
    blocks,
  });
}

// All Data, PDF: the three profile documents joined in order — Personal
// Information, the official Service Record form, then the Suspension
// Records document. Each keeps its own layout, so the file opens as that
// document's pages back to back rather than as one re-flowed report.
export async function exportEmployeeProfileAllDataPDF(
  employee,
  related = {},
  { save = true, details = null, templateBytes = {} } = {},
) {
  const personal = await exportEmployeePersonalPDF(employee, {
    save: false,
    templateBytes: templateBytes.personal ?? null,
  });

  const serviceRecords = await exportEmployeeServiceRecordsPDF(
    employee,
    related.serviceRecords || [],
    {
      save: false,
      details,
      templateBytes: templateBytes.service ?? null,
    },
  );

  const suspensions = await exportEmployeeSuspensionRecordsPDF(
    employee,
    related.suspensions || [],
    {
      save: false,
      templateBytes: templateBytes.suspension ?? null,
    },
  );

  const blob = await mergePDFBlobs([personal, serviceRecords, suspensions]);

  if (save) {
    const saved = await savePDFBlob(blob, profileFileName(employee, "pdf"));
    if (saved === false) return null;
  }

  return blob;
}

// ─────────────────────────────────────────────────────────────
// SECTION-SPECIFIC EXPORTS (Employee Profile tabs)
// ─────────────────────────────────────────────────────────────

// Personal Information + Plantilla + Appointment
const PERSONAL_SECTION_FIELDS = [
  { key: "full_name", label: "Full Name", get: formatEmployeeName },
  { key: "last_name", label: "Last Name" },
  { key: "first_name", label: "First Name" },
  { key: "middle_name", label: "Middle Name" },
  { key: "sex", label: "Sex" },
  { key: "date_of_birth", label: "Date of Birth", pdfFormat: displayDate },
  { key: "civil_status_code", label: "Civil Status" },
  { key: "citizenship_code", label: "Citizenship" },
  { key: "tin", label: "TIN", get: tinValue },
  { key: "eligibility", label: "Eligibility" },
  { key: "email_address", label: "Email Address" },
  { key: "mobile_number", label: "Mobile Number" },
  { key: "residential_address", label: "Residential Address" },
  { key: "position_title", label: "Position Title" },
  { key: "position_code", label: "Position Code" },
  { key: "salary_grade", label: "Salary Grade" },
  { key: "step", label: "Step" },
  { key: "plantilla_item_no", label: "Plantilla Item No." },

  { key: "position_level_name", label: "Position Level" },
  { key: "p_pa_attribute", label: "P/A Attribute" },
  { key: "operating_unit_name", label: "Operating Unit" },
  { key: "place_name", label: "Place of Assignment" },
  { key: "area_name", label: "Area" },
  { key: "area_type_name", label: "Area Type" },
  { key: "employment_type", label: "Employment Type" },
  { key: "employment_status_name", label: "Employment Status" },
  { key: "designation", label: "Designation" },
  { key: "salary", label: "Annual Salary", pdfFormat: money },
  { key: "origin_appointment", label: "Original Appointment", pdfFormat: displayDate },
  { key: "last_promotion", label: "Last Promotion", pdfFormat: displayDate },
  { key: "last_promotion_designation", label: "Last Promotion Designation" },
];

// ─────────────────────────────────────────────────────────────
// CSV DOCUMENT TEMPLATE
//
// public/templates/Export-template-with-header.csv.xlsx is the template
// the CSV exports start from: it carries the document header (the agency
// name and address) in one merged cell — the same letterhead the PDF and
// XLSX exports show.
//
// The template's lines come first in the file; the data table follows.
// ─────────────────────────────────────────────────────────────

const CSV_TEMPLATE_NAME = "Export-template-with-header.csv.xlsx";

// The template's lines, one CSV row each. A missing template must never
// stop an export — the document header is a header, not the data.
export async function loadCsvLetterhead(templateBytes = null) {
  try {
    const bytes = templateBytes ?? (await fetchTemplateBuffer(CSV_TEMPLATE_NAME));
    const workbook = XLSX.read(bytes, { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    // The letterhead is one merged cell — its lines become the CSV rows.
    const text = Object.entries(sheet)
      .filter(([ref]) => !ref.startsWith("!"))
      .map(([, cell]) => cell.v)
      .find((value) => typeof value === "string" && value.trim());

    if (!text) return [];

    return text.split(/\r?\n/).map((line) => [line.trim()]);
  } catch (error) {
    console.error(
      "CSV document template not loaded — exporting without the header:",
      error
    );
    return [];
  }
}

// The rows of a finished CSV file: the document header from the
// template, then the table's own header row, then the data.
export function csvFileRows({ letterhead = [], headers = [], rows = [] }) {
  return [...letterhead, headers, ...rows];
}

export const PERSONAL_XLSX_TEMPLATE_NAME = "Export-template-with-header.csv.xlsx";
const PERSONAL_XLSX_SHEET_PATH = "xl/worksheets/sheet1.xml";
const PERSONAL_XLSX_STYLES_PATH = "xl/styles.xml";
const PERSONAL_XLSX_HEADER_ROW = 10;
const PERSONAL_XLSX_COLUMNS = ["D", "E", "F", "G", "H", "I", "J", "K", "L"];

// Same PERSONAL_SECTION_FIELDS as the CSV. Text cells keep identifiers such
// as TIN, employee ID and mobile number from becoming scientific notation.
//
// A row is either a section heading — { section: "PERSONAL INFORMATION" } —
// or a label/value pair. A section heading is data, not a fixed first row:
// the Contract of Service document has two of them.
const isSectionRow = (row) =>
  typeof row === "object" && row !== null && "section" in row;

// A table row carries its own cells instead of a label/value pair:
//   { table: [headers] } → a header row
//   { row: [values] }    → a data row
// Tables write one cell per value (no merges), so a ledger keeps its own
// columns under the letterhead.
const isTableRow = (row) =>
  typeof row === "object" &&
  row !== null &&
  !Array.isArray(row) &&
  ("table" in row || "row" in row);

const personalXlsxRows = (employee) => [
  { section: "PERSONAL INFORMATION" },
  ...PERSONAL_SECTION_FIELDS.map((field) => [
    field.label,
    rawString(valueOf(employee, field)),
  ]),
];

function appendStyleEntries(stylesXml, collection, entries) {
  const openingTag = new RegExp(`<${collection}\\b[^>]*>`).exec(stylesXml)?.[0];
  if (!openingTag) throw new Error(`Personal XLSX template has no ${collection} collection`);

  const count = Number(/\bcount="(\d+)"/.exec(openingTag)?.[1]);
  if (!Number.isInteger(count)) {
    throw new Error(`Personal XLSX template has invalid ${collection} count`);
  }

  const updatedTag = openingTag.replace(/\bcount="\d+"/, `count="${count + entries.length}"`);
  const closingTag = `</${collection}>`;
  if (!stylesXml.includes(closingTag)) {
    throw new Error(`Personal XLSX template has no closing ${collection} tag`);
  }

  return {
    stylesXml: stylesXml
      .replace(openingTag, updatedTag)
      .replace(closingTag, `${entries.join("")}${closingTag}`),
    firstIndex: count,
  };
}

function appendPersonalXlsxStyles(stylesXml) {
  const fontEntries = [
    '<font><b/><color rgb="FFFFFFFF"/><name val="Arial"/><sz val="11"/></font>',
    '<font><b/><color rgb="FF1A3C6E"/><name val="Arial"/><sz val="11"/></font>',
    '<font><name val="Arial"/><sz val="11"/></font>',
  ];
  const fills = [
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1A3C6E"/><bgColor indexed="64"/></patternFill></fill>',
  ];
  const borderEntries = Array.from(
    { length: 3 },
    () => '<border><left/><right/><top/><bottom style="thin"><color rgb="FFCDD4DE"/></bottom><diagonal/></border>',
  );

  let updated = appendStyleEntries(stylesXml, "fonts", fontEntries);
  const fontIds = updated.firstIndex;
  stylesXml = updated.stylesXml;

  updated = appendStyleEntries(stylesXml, "fills", fills);
  const fillIds = updated.firstIndex;
  stylesXml = updated.stylesXml;

  updated = appendStyleEntries(stylesXml, "borders", borderEntries);
  const borderIds = updated.firstIndex;
  stylesXml = updated.stylesXml;

  const styleIds = { section: [], label: [], value: [] };
  const cellFormatStart = Number(
    /\bcount="(\d+)"/.exec(
      new RegExp(`<cellXfs\\b[^>]*>`).exec(stylesXml)?.[0] ?? "",
    )?.[1],
  );
  if (!Number.isInteger(cellFormatStart)) {
    throw new Error("Personal XLSX template has invalid cellXfs count");
  }
  const cellFormats = [];
  for (const [kind, fontId, fillId, alignment] of [
    ["section", fontIds, fillIds, "left"],
    ["label", fontIds + 1, 0, "left"],
    ["value", fontIds + 2, 0, "left"],
  ]) {
    for (let edge = 0; edge < 3; edge++) {
      styleIds[kind].push(cellFormatStart + cellFormats.length);
      cellFormats.push(
        `<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="${borderIds + edge}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${alignment}" vertical="center" wrapText="1"/></xf>`,
      );
    }
  }

  updated = appendStyleEntries(stylesXml, "cellXfs", cellFormats);
  return { stylesXml: updated.stylesXml, styleIds };
}

// One table row's cells, starting at D: the header row takes the bold label
// style, the data rows the plain value style, and the first/last cell of the
// row close the table's edges.
function tableRowCells(row, rowNumber, styleIds) {
  const values = row.table ?? row.row ?? [];
  const styleSet = row.table ? styleIds.label : styleIds.value;

  return values.map((value, index) => {
    const edge = index === 0 ? 0 : index === values.length - 1 ? 2 : 1;
    return cellXml(
      `${PERSONAL_XLSX_COLUMNS[index]}${rowNumber}`,
      styleSet[edge],
      value,
    );
  });
}

// Fill the existing template's blank area below its letterhead. Raw XML
// editing preserves the workbook's images, merges and formatting.
// The row list decides the document: the employee personal information, the
// contract of service and the profile's All Data documents share this one
// builder.
export async function buildXLSXTable(templateBytes, rows) {
  const zip = await JSZip.loadAsync(templateBytes);
  const sheetFile = zip.file(PERSONAL_XLSX_SHEET_PATH);
  if (!sheetFile) throw new Error("Personal XLSX template worksheet not found");

  let xml = await sheetFile.async("string");
  const stylesFile = zip.file(PERSONAL_XLSX_STYLES_PATH);
  if (!stylesFile) throw new Error("Personal XLSX template styles not found");
  const { stylesXml, styleIds } = appendPersonalXlsxStyles(
    await stylesFile.async("string"),
  );
  const lastRow = PERSONAL_XLSX_HEADER_ROW + rows.length - 1;
  const tableRows = rows.map((row, index) => {
    const rowNumber = PERSONAL_XLSX_HEADER_ROW + index;
    const isSection = isSectionRow(row);
    const cells = isTableRow(row)
      ? tableRowCells(row, rowNumber, styleIds)
      : PERSONAL_XLSX_COLUMNS.map((column, columnIndex) => {
          const edge = columnIndex === 0
            ? 0
            : columnIndex === PERSONAL_XLSX_COLUMNS.length - 1
              ? 2
              : 1;
          if (isSection) {
            return cellXml(
              `${column}${rowNumber}`,
              styleIds.section[edge],
              column === "D" ? row.section : "",
            );
          }

          const groupColumn = columnIndex < 3 ? columnIndex : columnIndex - 3;
          const groupLength = columnIndex < 3 ? 3 : 6;
          const groupEdge = groupColumn === 0 ? 0 : groupColumn === groupLength - 1 ? 2 : 1;
          const cellKind = columnIndex < 3 ? "label" : "value";
          const value = column === "D" ? row[0] : column === "G" ? row[1] : "";
          return cellXml(
            `${column}${rowNumber}`,
            styleIds[cellKind][groupEdge],
            value,
          );
        });
    return `<row r="${rowNumber}" spans="4:12">${cells.join("")}</row>`;
  });
  const merges = rows
    .map((row, index) => {
      if (isTableRow(row)) return "";

      const rowNumber = PERSONAL_XLSX_HEADER_ROW + index;
      return isSectionRow(row)
        ? `<mergeCell ref="D${rowNumber}:L${rowNumber}"/>`
        : `<mergeCell ref="D${rowNumber}:F${rowNumber}"/><mergeCell ref="G${rowNumber}:L${rowNumber}"/>`;
    })
    .join("");

  if (!xml.includes("</sheetData>")) {
    throw new Error("Personal XLSX template worksheet has no sheet data");
  }
  xml = xml.replace("</sheetData>", `${tableRows.join("")}</sheetData>`);
  xml = xml.replace(/<dimension ref="[^"]+"/, `<dimension ref="D2:L${lastRow}"`);

  const mergeCellsPattern = /<mergeCells count="(\d+)">([\s\S]*?)<\/mergeCells>/;
  if (!mergeCellsPattern.test(xml)) {
    throw new Error("Personal XLSX template worksheet has no merge cells");
  }
  // The count must match the elements: a section heading merges once, a
  // label/value row twice.
  const addedMerges = (merges.match(/<mergeCell /g) || []).length;
  xml = xml.replace(mergeCellsPattern, (_, count, existing) =>
    `<mergeCells count="${Number(count) + addedMerges}">${existing}${merges}</mergeCells>`,
  );

  zip.file(PERSONAL_XLSX_SHEET_PATH, xml);
  zip.file(PERSONAL_XLSX_STYLES_PATH, stylesXml);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

// The employee personal information document.
export async function buildPersonalXLSX(templateBytes, employee) {
  return buildXLSXTable(templateBytes, personalXlsxRows(employee));
}

export async function xlsxLetterheadVisual(zip, worksheet, rowCount) {
  const drawing = await zip.file("xl/drawings/drawing1.xml")?.async("string");
  const relationships = await zip
    .file("xl/drawings/_rels/drawing1.xml.rels")
    ?.async("string");
  if (!drawing || !relationships) {
    throw new Error("Personal XLSX template letterhead images not found");
  }

  const targets = new Map(
    [...relationships.matchAll(/<Relationship\b[^>]*\/>/g)].map(([tag]) => [
      /\bId="([^"]+)"/.exec(tag)?.[1],
      /\bTarget="([^"]+)"/.exec(tag)?.[1],
    ]),
  );
  const logos = [];
  for (const [, anchor] of drawing.matchAll(
    /<xdr:twoCellAnchor>([\s\S]*?)<\/xdr:twoCellAnchor>/g,
  )) {
    const from = /<xdr:from>[\s\S]*?<xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/.exec(anchor);
    const to = /<xdr:to>[\s\S]*?<xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/.exec(anchor);
    const relationshipId = /\br:embed="([^"]+)"/.exec(anchor)?.[1];
    const target = targets.get(relationshipId);
    if (!from || !to || !target) continue;

    const column = Number(from[1]);
    const row = Number(from[2]);
    const endColumn = Number(to[1]);
    const endRow = Number(to[2]);

    const filePath = `xl/${target.replace(/^\.\.\//, "")}`;
    const image = zip.file(filePath);
    if (!image) throw new Error(`Personal XLSX template image not found: ${filePath}`);

    const bytes = await image.async("uint8array");
    const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
    const extension = /\.([^.]+)$/.exec(filePath)?.[1]?.toLowerCase();
    const mime = extension === "jpg" || extension === "jpeg" ? "image/jpeg" : "image/png";
    logos.push({
      side: column < 6 ? "left" : "right",
      column,
      row,
      endColumn,
      endRow,
      src: `data:${mime};base64,${btoa(binary)}`,
    });
  }

  if (logos.length === 0) {
    throw new Error("Personal XLSX template has no letterhead images");
  }

  const cells = xlsxRowsFromSheet(worksheet, rowCount);
  return {
    headerText: String(worksheet.D2?.v ?? ""),
    logos: logos.sort((left, right) => left.column - right.column),
    rows: cells,
    layout: {
      columnCount: 13,
      letterheadRows: 8,
      tableStartColumn: 3,
      tableColumnCount: 9,
      tableStartRow: PERSONAL_XLSX_HEADER_ROW,
    },
  };
}

function xlsxRowsFromSheet(worksheet, rowCount) {
  return Array.from({ length: rowCount }, (_, index) => {
    const row = PERSONAL_XLSX_HEADER_ROW + index;
    return [worksheet[`D${row}`]?.v ?? "", worksheet[`G${row}`]?.v ?? ""];
  });
}

export async function exportEmployeePersonalXLSX(employee) {
  const template = await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME);
  const bytes = await buildPersonalXLSX(template, employee);
  const fileName = personalFileName(employee, "xlsx");
  saveBytes(bytes, fileName);

  // The written workbook is returned so the audit log can retain the exact
  // file without rebuilding it.
  return { bytes, fileName };
}

// The download and preview use the same filled workbook, including its
// original letterhead assets and employee cell values.
export async function xlsxTablePreview(rows, { templateBytes = null } = {}) {
  const template = templateBytes ?? (await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME));
  const bytes = await buildXLSXTable(template, rows);
  const zip = await JSZip.loadAsync(bytes);
  const workbook = XLSX.read(bytes, { type: "array" });
  const name = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[name];
  const visual = await xlsxLetterheadVisual(zip, worksheet, rows.length);

  return {
    visual: {
      headerText: visual.headerText,
      logos: visual.logos.map(({ side, src, column, row, endColumn, endRow }) => ({
        side,
        src,
        column,
        row,
        endColumn,
        endRow,
      })),
      layout: visual.layout,
    },
    sheets: [{
      name,
      rows: visual.rows,
      startRow: PERSONAL_XLSX_HEADER_ROW,
    }],
  };
}

export async function personalXlsxPreview(employee, { templateBytes = null } = {}) {
  return xlsxTablePreview(personalXlsxRows(employee), { templateBytes });
}

export function exportEmployeePersonalPDF(
  employee,
  { save = true, templateBytes = null } = {}
) {
  const blocks = [{
    kind: "fields",
    title: "Personal Information",
    fields: PERSONAL_SECTION_FIELDS.map((field) => ({
      label: field.label,
      value: field.pdfFormat ? field.pdfFormat(employee?.[field.key]) : pdfString(employee, field),
    })),
  }];

  return exportTemplatePDF({
    blocks,
    title: "Employee Personal Information",
    subject: "Employee Personal Information",
    fileName: personalFileName(employee, "pdf"),
    save,
    templateBytes,
    topMargin: 725,
  });
}

// ─────────────────────────────────────────────────────────────
// CONTRACT OF SERVICE EXPORT
//
// The same document set the employee profile exports — PDF on the
// letterhead, CSV with the document header, XLSX from the letterhead
// workbook — built from the contract record's own fields.
//
// The contract record names a few fields differently from the employee
// record (civil_status vs civil_status_code, tin_id vs tin, email vs
// email_address, contact_number vs mobile_number), so the record is
// mapped onto the names the export helpers read.
// ─────────────────────────────────────────────────────────────

export function contractExportRecord(record) {
  if (!record) return null;

  return {
    ...record,
    civil_status_code: record.civil_status,
    citizenship_code: record.citizenship,
    tin: record.tin_id,
    email_address: record.email,
    mobile_number: record.contact_number,
  };
}

// Only the fields the contract record actually carries.
const CONTRACT_SECTIONS = [
  {
    title: "Personal Information",
    fields: [
      { key: "full_name", label: "Full Name", get: formatEmployeeName },
      { key: "sex", label: "Sex" },
      { key: "date_of_birth", label: "Date of Birth", pdfFormat: displayDate },
      { key: "civil_status_code", label: "Civil Status" },
      { key: "citizenship_code", label: "Citizenship" },
      { key: "tin", label: "TIN", get: tinValue },
      { key: "email_address", label: "Email Address" },
      { key: "mobile_number", label: "Mobile Number" },
    ],
  },
  {
    title: "Contract Information",
    fields: [
      { key: "contract_information_id", label: "Contract ID Number", forceText: true, get: (record) => record?.contract_information_id || record?.employee_id },
      { key: "position", label: "Position" },
      { key: "employment_status_name", label: "Contract Type" },
      { key: "engagement_date", label: "Date Hired", pdfFormat: displayDate },
      { key: "separation_date", label: "Date of Separation", pdfFormat: displayDate },
      { key: "separation_cause", label: "Reason for Separation" },
    ],
  },
];

export function contractFileName(record, ext) {
  return `${employeeFileStem(record)}_Contract_Information_${stampDate()}.${ext}`;
}

// The file name of the list export: every contract in one document.
export function contractListFileName(ext) {
  return `contract-of-service-full-details-${stampDate()}.${ext}`;
}

// One contract's blocks — the sections the profile document prints, shared
// by the single-contract export and the list export.
const contractSectionBlocks = (record) =>
  CONTRACT_SECTIONS.map((section) => ({
    kind: "fields",
    title: section.title,
    fields: section.fields.map((field) => ({
      label: field.label,
      value: field.pdfFormat
        ? field.pdfFormat(valueOf(record, field))
        : pdfString(record, field),
    })),
  }));

// The CSV rows of the contract document: a section heading, then its fields.
const contractCsvRows = (record) =>
  CONTRACT_SECTIONS.flatMap((section) => [
    [section.title.toUpperCase(), ""],
    ...section.fields.map((field) => [field.label, csvCell(record, field)]),
  ]);

// The XLSX rows of the same document — a section heading is marked, not a
// label/value pair.
export const contractXlsxRows = (record) =>
  CONTRACT_SECTIONS.flatMap((section) => [
    { section: section.title.toUpperCase() },
    ...section.fields.map((field) => [
      field.label,
      rawString(valueOf(record, field)),
    ]),
  ]);

// The CSV content of the Contract of Service export. The file and its
// preview are built from this one function, so they can never drift apart.
export async function contractCsvContent(record, { letterhead = null } = {}) {
  return {
    letterhead: letterhead ?? (await loadCsvLetterhead()),
    headers: ["Field", "Value"],
    rows: contractCsvRows(record),
  };
}

export async function exportContractProfileCSV(record) {
  const content = await contractCsvContent(record);
  downloadCSVFile(
    contractFileName(record, "csv"),
    [],
    csvFileRows(content)
  );
}

export function exportContractProfilePDF(
  record,
  { save = true, templateBytes = null } = {}
) {
  const blocks = contractSectionBlocks(record);

  return exportTemplatePDF({
    blocks,
    title: "Contract of Service Information",
    subject: "Contract of Service Information",
    fileName: contractFileName(record, "pdf"),
    save,
    templateBytes,
  });
}

// Full Contract Data, for the Contract of Service page: every field of every
// contract in the list, one record per page — the same sections the contract
// profile document prints.
export function exportContractListPDF(
  records = [],
  { save = true, templateBytes = null } = {},
) {
  if (!records || records.length === 0) {
    showError("No contract data available for export.", { key: "export" });
    return;
  }

  const blocks = [];

  records.forEach((record, index) => {
    const mapped = contractExportRecord(record);

    blocks.push({
      kind: "heading",
      text: `${index + 1}. ${employeeName(mapped)}`,
      pageBreakBefore: index > 0,
    });
    blocks.push(...contractSectionBlocks(mapped));
  });

  return exportTemplatePDF({
    blocks,
    title: "Contract of Service / Job Order — Full Details",
    subject: "Contract of Service / Job Order — Full Details",
    fileName: contractListFileName("pdf"),
    save,
    templateBytes,
  });
}

export async function exportContractProfileXLSX(record) {
  const template = await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME);
  const bytes = await buildXLSXTable(template, contractXlsxRows(record));
  const fileName = contractFileName(record, "xlsx");
  saveBytes(bytes, fileName);
  return { bytes, fileName };
}

export async function contractXlsxPreview(record, { templateBytes = null } = {}) {
  return xlsxTablePreview(contractXlsxRows(record), { templateBytes });
}

// ─────────────────────────────────────────────────────────────
// CONTRACT LIST XLSX (Contract of Service page)
//
// The two documents the page exports as PDF, as workbooks on the same
// letterhead the Personal Information document uses (buildXLSXTable): the
// compact table of the contracts in view, and every field of each contract
// stacked under the numbered heading the full PDF gives it, in the same two
// sections the PDF prints.
// ─────────────────────────────────────────────────────────────

// The Data Only table names a contract by its full name, exactly as the
// page's table and its PDF do.
const contractListName = (record) =>
  String(record?.full_name ?? "").trim() || employeeName(record);

const CONTRACT_DATA_XLSX_TITLE = "Contract of Service / Job Order";

const CONTRACT_DATA_XLSX_COLUMNS = [
  { label: "NO.", get: (record, index) => index + 1 },
  { label: "FULL NAME", get: contractListName },
  { label: "SEX", key: "sex" },
  { label: "CIVIL STATUS", key: "civil_status" },
  {
    label: "DATE HIRED",
    // The Data Only table shows dates the way the page's table does.
    get: (record) =>
      record.engagement_date ? formatDisplayDate(record.engagement_date) : "",
  },
  { label: "EMPLOYMENT STATUS", key: "employment_status_name" },
];

// The contract API names a few fields differently from the export columns
// (civil_status / tin_id / email / contact_number), so every record is mapped
// once, here, exactly as the single-contract export maps it.
const contractXlsxRecords = (records = []) => records.map(contractExportRecord);

// The Data Only workbook's rows: the table the PDF prints, under its own
// title. The letterhead template decides the column widths and the styling.
export const contractDataXlsxRows = (records = []) => [
  { section: CONTRACT_DATA_XLSX_TITLE },
  { table: CONTRACT_DATA_XLSX_COLUMNS.map((column) => column.label) },
  ...contractXlsxRecords(records).map((record, index) => ({
    row: CONTRACT_DATA_XLSX_COLUMNS.map((column) => {
      const value = column.get ? column.get(record, index) : record?.[column.key];
      return value === null || value === undefined ? "" : String(value);
    }),
  })),
];

// The Full Contract Data workbook's rows: one contract after another under a
// single letterhead — each one's numbered heading, then its two sections,
// laid out exactly as the profile's Personal Information document lays them
// out. The PDF starts every contract on its own page; in a workbook a blank
// row is the same breath between two records.
export const contractListXlsxRows = (records = []) => {
  const rows = [];

  contractXlsxRecords(records).forEach((record, index) => {
    if (index > 0) rows.push(["", ""]);
    rows.push({ section: `${index + 1}. ${employeeName(record)}` });
    rows.push(...contractXlsxRows(record));
  });

  return rows;
};

export async function buildContractDataXLSX(records = [], { templateBytes = null } = {}) {
  const template = templateBytes ?? (await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME));
  return buildXLSXTable(template, contractDataXlsxRows(records));
}

export async function buildContractFullXLSX(records = [], { templateBytes = null } = {}) {
  const template = templateBytes ?? (await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME));
  return buildXLSXTable(template, contractListXlsxRows(records));
}

// The letterhead workbook's own cells, read from the table's first row down —
// the grid the export preview shows. Every column is read (unlike
// xlsxTablePreview, which reads only a label/value pair), so a table's cells
// all reach the preview.
export async function letterheadXlsxPreview(rows, { templateBytes = null } = {}) {
  const template = templateBytes ?? (await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME));
  const bytes = await buildXLSXTable(template, rows);
  const workbook = XLSX.read(bytes, { type: "array" });
  const name = workbook.SheetNames[0];
  const sheet = workbook.Sheets[name];
  // !ref is 0-based; the cells are read by their sheet row number, so the
  // last row of the range is read as the 1-based number it is written as.
  const lastRow = XLSX.utils.decode_range(sheet["!ref"]).e.r + 1;
  const grid = [];

  for (let row = PERSONAL_XLSX_HEADER_ROW; row <= lastRow; row++) {
    grid.push(
      PERSONAL_XLSX_COLUMNS.map((column) => sheet[`${column}${row}`]?.v ?? ""),
    );
  }

  return {
    sheets: [{ name, rows: grid, startRow: PERSONAL_XLSX_HEADER_ROW }],
  };
}

export async function contractDataXlsxPreview(records = [], options = {}) {
  return letterheadXlsxPreview(contractDataXlsxRows(records), options);
}

export async function contractFullXlsxPreview(records = [], options = {}) {
  return letterheadXlsxPreview(contractListXlsxRows(records), options);
}

export async function exportContractDataXLSX(records = []) {
  if (!records || records.length === 0) {
    showError("No contract data available for export.", { key: "export" });
    return null;
  }

  const bytes = await buildContractDataXLSX(records);
  const fileName = `contract-of-service-${stampDate()}.xlsx`;
  saveBytes(bytes, fileName);
  return { bytes, fileName };
}

export async function exportContractFullXLSX(records = []) {
  if (!records || records.length === 0) {
    showError("No contract data available for export.", { key: "export" });
    return null;
  }

  const bytes = await buildContractFullXLSX(records);
  const fileName = contractListFileName("xlsx");
  saveBytes(bytes, fileName);
  return { bytes, fileName };
}

// The official Service Record form: the template PDF with the record's
// details written into its blanks. `details` are the values the HR officer
// may have edited before exporting.
export async function exportEmployeeServiceRecordsPDF(
  employee,
  serviceRecords = [],
  { save = true, templateBytes = null, details = null } = {}
) {
  const blob = await buildServiceRecordPDF(
    employee,
    serviceRecords,
    details || {},
    { templateBytes },
  );

  if (save) {
    const saved = await savePDFBlob(blob, serviceRecordFileName(employee, "pdf"));
    if (saved === false) return null;
  }

  return blob;
}

// Suspension Records
const SUSPENSION_HEADERS = ["No.", "Start Date", "End Date", "Remarks", "Status"];

export function exportEmployeeSuspensionRecordsPDF(
  employee,
  suspensionRecords = [],
  { save = true, templateBytes = null } = {}
) {
  const blocks = [];
  const name = formatEmployeeName(employee) || employee?.full_name || `Employee ${employee?.employee_id ?? ""}`.trim();

  blocks.push({
    kind: "fields",
    title: "Employee",
    fields: [
      { label: "Name", value: name },
      { label: "Position", value: employee?.position_title ?? "—" },
      { label: "Plantilla Item No.", value: employee?.plantilla_item_no ?? "—" },
    ],
  });

  if (suspensionRecords.length) {
    blocks.push({
      kind: "table",
      title: "Suspension History",
      headers: SUSPENSION_HEADERS,
      colWeights: [8, 20, 20, 32, 20],
      rows: suspensionRecords.map((suspension, index) => [
        index + 1,
        displayDate(suspension.start_date),
        suspension.end_date ? displayDate(suspension.end_date) : "—",
        suspension.remarks || "—",
        suspension.status || "—",
      ]),
    });
  } else {
    blocks.push({
      kind: "fields",
      title: "Suspension History",
      fields: [{ label: "Suspension Records", value: "No suspension records on file." }],
    });
  }

  return exportTemplatePDF({
    blocks,
    title: "Employee Suspension Records",
    subject: "Employee Suspension Records",
    fileName: suspensionRecordsFileName(employee, "pdf"),
    save,
    templateBytes,
  });
}

export { exportEmployeeDataOnlyXLSX };

// ─────────────────────────────────────────────────────────────
// PROFILE EXPORT PREVIEW METADATA
//
// One entry per document the profile can export, in the order the Export
// dropdown lists them: the whole record first, then each section. A section
// with no XLSX export offers PDF only; "All Data" is the combined profile
// document (every field plus the service and suspension ledgers) in both
// PDF and XLSX.
// ─────────────────────────────────────────────────────────────

export const PROFILE_EXPORT_OPTIONS = {
  all: {
    label: "All Data",
    formats: ["pdf", "xlsx"],
  },
  personal: {
    label: "Personal Information",
    formats: ["pdf", "xlsx"],
  },
  history: {
    label: "Service Record",
    formats: ["pdf", "xlsx"],
  },
  suspension: {
    label: "Suspension Records",
    formats: ["pdf"],
  },
};
