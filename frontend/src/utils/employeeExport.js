import * as XLSX from "xlsx";
import JSZip from "jszip";
import { downloadCSVFile, drawReportPDF } from "./exportFile.js";
import { exportTemplatePDF } from "./exportTemplatePDF.js";
import { cellXml, fetchTemplateBuffer, saveBytes } from "./templateXLSX.js";
import { formatEmployeeName } from "./display.js";
import { formatTinDisplay } from "./tin.js";
import { latestSuspension } from "./employeeRecord.js";
import { exportFullDetailsXLSX } from "./exportXLSX.js";
import { exportEmployeeDataOnlyXLSX } from "./exportEmployeeDataOnlyXLSX.js";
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
  { key: "plantilla_id", label: "Plantilla ID", weight: 10, forceText: true, section: "Position Information" },
  { key: "item_number", label: "Item No.", weight: 8, forceText: true, section: "Position Information" },
  { key: "plantilla_year", label: "Plantilla Year", weight: 10, section: "Position Information" },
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

const FULL_FIELDS = EXPORTED_FIELDS;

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
// Two report types × two formats, all driven by FULL_FIELDS / CORE_FIELDS:
//   "full" → section-based Full Details report (every field)
//   "core" → compact roster table (Employee Data Only)
// ─────────────────────────────────────────────────────────────

function listFields(variant) {
  return variant === "core" ? CORE_FIELDS : FULL_FIELDS;
}

function listFileName(variant, ext) {
  const stem = variant === "core" ? "employees-data" : "employees-full-details";
  return `${stem}-${stampDate()}.${ext}`;
}

// The CSV content of the list export — the headers and the rows the file
// holds, built in one place so the file and any preview cannot drift apart.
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
  downloadCSVFile(listFileName(variant, "csv"), content.headers, content.rows);
}

// Sections for one employee — shared by the Full Details report and the
// single-employee Profile document.
//
// The employee id is not printed: the printed record identifies the person by
// name, and the id stays in the data exports (CSV, XLSX) where it is the
// primary key.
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

export function exportEmployeeListPDF(
  employees = [],
  variant = "core",
  { save = true, templateBytes = null } = {},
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
      fileName: listFileName("core", "pdf"),
      save,
      templateBytes,
      compact: true,
    });
  }

  // Full Details: one employee per section set, on the letterhead, in the
  // same sections the detail reports use. The report type (9 pt values, 9 pt
  // bold labels, navy section bars) is used here; a full record runs over as
  // many pages as it needs.
  const blocks = [];
  employees.forEach((employee, index) => {
    blocks.push({
      kind: "heading",
      text: `${index + 1}. ${employeeName(employee)}`,
      pageBreakBefore: index > 0,
    });
    blocks.push(...sectionBlocks(employee));
  });

  return exportTemplatePDF({
    blocks,
    title: "Employee Roster — Full Details",
    subject: "Employee Roster — Full Details",
    fileName: listFileName("full", "pdf"),
    save,
    templateBytes,
  });
}

// ─────────────────────────────────────────────────────────────
// EMPLOYEE PROFILE EXPORT (single employee)
// ─────────────────────────────────────────────────────────────

const serviceRecordsOf = (related) => related?.serviceRecords || [];
const suspensionsOf = (related) => related?.suspensions || [];

// Field,Value rows across every available employee field, followed by the
// service-record and suspension ledgers (also as Field/Value rows).
export function exportEmployeeProfileCSV(employee, related = {}) {
  const rows = EXPORTED_FIELDS.map((field) => [
    field.label,
    csvCell(employee, field),
  ]);

  serviceRecordsOf(related).forEach((record, index) => {
    const prefix = `Service Record ${index + 1} - `;
    rows.push([`${prefix}Date From`, rawString(record.date_from)]);
    rows.push([`${prefix}Date To`, record.date_to ? rawString(record.date_to) : "Present"]);
    rows.push([`${prefix}Designation`, rawString(record.designation)]);
    rows.push([`${prefix}Employment Status`, rawString(record.status || record.employment_status_name)]);
    rows.push([`${prefix}Monthly Salary`, rawString(record.salary)]);
    rows.push([`${prefix}Station`, rawString(record.station || record.station_name)]);
    rows.push([`${prefix}Leave Without Pay`, rawString(record.leave_without_pay)]);
    rows.push([`${prefix}Original Appointment`, Number(record.is_original_appointment) ? "Yes" : ""]);
    rows.push([`${prefix}Separation Cause`, rawString(record.separation_cause)]);
  });

  suspensionsOf(related).forEach((suspension, index) => {
    const prefix = `Suspension ${index + 1} - `;
    rows.push([`${prefix}Start Date`, rawString(suspension.start_date)]);
    rows.push([`${prefix}End Date`, rawString(suspension.end_date)]);
    rows.push([`${prefix}Remarks`, rawString(suspension.remarks)]);
  });

  downloadCSVFile(profileFileName(employee, "csv"), ["Field", "Value"], rows);
}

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

// One employee → profile document in either format. Shared by the profile
// page header and the employees-list context menu.
export function exportEmployeeRecord(employee, related = {}, format = "csv") {
  if (!employee) return undefined;
  if (format === "pdf") return exportEmployeeProfilePDF(employee, related);
  exportEmployeeProfileCSV(employee, related);
  return undefined;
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
  { key: "item_number", label: "Item No." },
  { key: "plantilla_year", label: "Plantilla Year" },
  { key: "position_level_name", label: "Position Level" },
  { key: "p_pa_attribute", label: "P/A Attribute" },
  { key: "operating_unit_name", label: "Operating Unit" },
  { key: "place_name", label: "Place of Assignment" },
  { key: "area_name", label: "Area" },
  { key: "area_type_name", label: "Area Type" },
  { key: "employment_type", label: "Employment Type" },
  { key: "employment_status_name", label: "Employment Status" },
  { key: "designation", label: "Designation" },
  { key: "salary", label: "Monthly Salary", pdfFormat: money },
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

// The CSV content of the Personal export. The file and its preview are
// built from this one function, so they can never drift apart.
export async function personalCsvContent(employee, { letterhead = null } = {}) {
  return {
    letterhead: letterhead ?? (await loadCsvLetterhead()),
    headers: ["Field", "Value"],
    rows: PERSONAL_SECTION_FIELDS.map((field) => [
      field.label,
      csvCell(employee, field),
    ]),
  };
}

export async function exportEmployeePersonalCSV(employee) {
  const content = await personalCsvContent(employee);
  downloadCSVFile(
    personalFileName(employee, "csv"),
    [],
    csvFileRows(content)
  );
}

const PERSONAL_XLSX_TEMPLATE_NAME = "Export-template-with-header.csv.xlsx";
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

// Fill the existing template's blank area below its letterhead. Raw XML
// editing preserves the workbook's images, merges and formatting.
// The row list decides the document: the employee personal information and
// the contract of service documents share this one builder.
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
    const cells = PERSONAL_XLSX_COLUMNS.map((column, columnIndex) => {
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

async function personalXlsxVisual(zip, worksheet, rowCount) {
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
  saveBytes(
    bytes,
    personalFileName(employee, "xlsx"),
  );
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
  const visual = await personalXlsxVisual(zip, worksheet, rows.length);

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
  const blocks = CONTRACT_SECTIONS.map((section) => ({
    kind: "fields",
    title: section.title,
    fields: section.fields.map((field) => ({
      label: field.label,
      value: field.pdfFormat
        ? field.pdfFormat(valueOf(record, field))
        : pdfString(record, field),
    })),
  }));

  return exportTemplatePDF({
    blocks,
    title: "Contract of Service Information",
    subject: "Contract of Service Information",
    fileName: contractFileName(record, "pdf"),
    save,
    templateBytes,
  });
}

export async function exportContractProfileXLSX(record) {
  const template = await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME);
  const bytes = await buildXLSXTable(template, contractXlsxRows(record));
  saveBytes(bytes, contractFileName(record, "xlsx"));
}

export async function contractXlsxPreview(record, { templateBytes = null } = {}) {
  return xlsxTablePreview(contractXlsxRows(record), { templateBytes });
}

// Service Records — mirrors the official template column structure
// (service-record-template-csv.csv): one "Separation - Date/Cause" column,
// never a hand-joined "/" of date plus cause.
const SERVICE_RECORD_HEADERS = [
  "Services - From",
  "Services - To",
  "Record of Appointment - Designation",
  "Record of Appointment - Status",
  "Record of Appointment - Salary",
  "Office Entity/Division - Station / Place of Assignment",
  "L/V Abs - W/O Pay",
  "Separation - Date/Cause",
];

// Same value mapping the Service Record table/XLSX uses: the Original
// Appointment marker or the stored separation cause.
const serviceRecordRow = (record) => [
  record.date_from || "",
  record.date_to ? record.date_to : "Present",
  record.designation || "",
  record.status || record.employment_status_name || "",
  record.salary ?? "",
  record.station || record.station_name || "",
  record.leave_without_pay || "None",
  Number(record.is_original_appointment) ? "Original Appointment" : (record.separation_cause || ""),
];

// The CSV content of the Service Record export — the file and its
// preview come from this one function.
export async function serviceRecordCsvContent(
  serviceRecords = [],
  { letterhead = null } = {}
) {
  return {
    letterhead: letterhead ?? (await loadCsvLetterhead()),
    headers: SERVICE_RECORD_HEADERS,
    rows: serviceRecords.map(serviceRecordRow),
  };
}

export async function exportEmployeeServiceRecordsCSV(employee, serviceRecords = []) {
  const content = await serviceRecordCsvContent(serviceRecords);
  downloadCSVFile(serviceRecordFileName(employee, "csv"), [], csvFileRows(content));
}

export function exportEmployeeServiceRecordsPDF(
  employee,
  serviceRecords = [],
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

  if (serviceRecords.length) {
    blocks.push({
      kind: "table",
      title: "Service Record History",
      headers: SERVICE_RECORD_HEADERS,
      colWeights: [22, 22, 42, 26, 26, 42, 24, 30],
      rows: serviceRecords.map((record) => [
        displayDate(record.date_from),
        record.date_to ? displayDate(record.date_to) : "Present",
        record.designation || "—",
        record.status || record.employment_status_name || "—",
        money(record.salary),
        record.station || record.station_name || "—",
        record.leave_without_pay || "None",
        Number(record.is_original_appointment) ? "Original Appointment" : (record.separation_cause || "—"),
      ]),
    });
  } else {
    blocks.push({
      kind: "fields",
      title: "Service Record History",
      fields: [{ label: "Service Records", value: "No service records on file." }],
    });
  }

  return exportTemplatePDF({
    blocks,
    title: "Employee Service Records",
    subject: "Employee Service Records",
    fileName: serviceRecordFileName(employee, "pdf"),
    save,
    templateBytes,
  });
}

// Suspension Records
const SUSPENSION_HEADERS = ["No.", "Start Date", "End Date", "Remarks", "Status"];

// The CSV content of the Suspension export — the file and its preview
// come from this one function.
export async function suspensionCsvContent(
  suspensionRecords = [],
  { letterhead = null } = {}
) {
  return {
    letterhead: letterhead ?? (await loadCsvLetterhead()),
    headers: SUSPENSION_HEADERS,
    rows: suspensionRecords.map((suspension, index) => [
      index + 1,
      suspension.start_date || "",
      suspension.end_date || "",
      suspension.remarks || "",
      suspension.status || "",
    ]),
  };
}

export async function exportEmployeeSuspensionRecordsCSV(employee, suspensionRecords = []) {
  const content = await suspensionCsvContent(suspensionRecords);
  // The header row stays part of the rows (as it always was) so the file
  // is byte-identical to what the system exported before.
  downloadCSVFile(
    suspensionRecordsFileName(employee, "csv"),
    [],
    csvFileRows(content)
  );
}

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
      { label: "Employee ID", value: employee?.employee_id ?? "—" },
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

export { exportFullDetailsXLSX, exportEmployeeDataOnlyXLSX };

// ─────────────────────────────────────────────────────────────
// PROFILE EXPORT PREVIEW METADATA
//
// One entry per profile tab: the label shown on the Export button and
// the formats the preview modal offers. Suspensions have no XLSX
// export, so that list stops at CSV.
// ─────────────────────────────────────────────────────────────

export const PROFILE_EXPORT_OPTIONS = {
  personal: {
    label: "Export Personal Information",
    formats: ["pdf", "csv", "xlsx"],
  },
  history: {
    label: "Export Service Records",
    formats: ["pdf", "csv", "xlsx"],
  },
  suspension: {
    label: "Export Suspension Records",
    formats: ["pdf", "csv"],
  },
};
