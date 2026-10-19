import * as XLSX from "xlsx";
import { downloadCSVFile, drawReportPDF } from "./exportFile";
import { formatEmployeeName } from "./display";
import { exportFullDetailsXLSX } from "./exportXLSX";
import { exportEmployeeDataOnlyXLSX } from "./exportEmployeeDataOnlyXLSX";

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
  { key: "tin", label: "TIN", weight: 14, forceText: true, section: "Personal Information" },
  { key: "email_address", label: "Email Address", weight: 20, core: true, section: "Personal Information" },
  { key: "mobile_number", label: "Mobile Number", weight: 13, forceText: true, section: "Personal Information" },
  { key: "residential_address", label: "Residential Address", weight: 28, section: "Personal Information" },

  // Employment
  { key: "employment_type", label: "Employment Type", weight: 13, section: "Employment Information" },
  { key: "employment_status_name", label: "Employment Status", weight: 16, core: true, section: "Employment Information" },
  { key: "eligibility", label: "Eligibility", weight: 18, section: "Employment Information" },
  { key: "origin_appointment", label: "Original Appointment", weight: 13, section: "Employment Information", pdfFormat: displayDate },
  { key: "salary", label: "Monthly Salary", weight: 14, core: true, section: "Employment Information", pdfFormat: money },
  { key: "step", label: "Step", weight: 6, section: "Employment Information" },
  { key: "separation_date", label: "Separation Date", weight: 12, section: "Employment Information", pdfFormat: displayDate },
  { key: "separation_cause", label: "Separation Cause", weight: 16, section: "Employment Information" },

  // Position
  { key: "position_title", label: "Position Title", weight: 22, core: true, section: "Position Information" },
  { key: "position_code", label: "Position Code", weight: 12, forceText: true, section: "Position Information" },
  { key: "plantilla_item_no", label: "Plantilla Item No.", weight: 24, core: true, forceText: true, section: "Position Information" },
  { key: "item_number", label: "Item No.", weight: 8, forceText: true, section: "Position Information" },
  { key: "plantilla_year", label: "Plantilla Year", weight: 10, section: "Position Information" },
  { key: "salary_grade", label: "Salary Grade", weight: 9, core: true, section: "Position Information" },
  { key: "position_level_name", label: "Position Level", weight: 14, section: "Position Information" },
  { key: "designation", label: "Designation", weight: 18, section: "Position Information" },
  { key: "p_pa_attribute", label: "P/A Attribute", weight: 14, section: "Position Information" },

  // Assignment
  { key: "operating_unit_name", label: "Operating Unit", weight: 20, core: true, section: "Assignment Information" },
  { key: "place_name", label: "Place of Assignment", weight: 18, core: true, section: "Assignment Information" },
  { key: "area_name", label: "Area", weight: 14, section: "Assignment Information" },
  { key: "area_code", label: "Area Code", weight: 9, forceText: true, section: "Assignment Information" },
  { key: "area_type_name", label: "Area Type", weight: 12, section: "Assignment Information" },

  // Career / service
  { key: "last_promotion", label: "Last Promotion", weight: 13, section: "Career / Service Information", pdfFormat: displayDate },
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

const FULL_FIELDS = EMPLOYEE_FIELDS;

// Employee Data Only — exactly 8 columns matching the template order
// "No." is a generated sequence number (not Employee ID).
const CORE_FIELDS = [
  { key: "__seq__", label: "No.", weight: 5, core: true, get: () => "" },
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
  "position_level_initial",
  "p_pa_attribute",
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

export function exportEmployeeListCSV(employees = [], variant = "core") {
  const fields = listFields(variant);
  downloadCSVFile(
    listFileName(variant, "csv"),
    fields.map((field) => field.label),
    employees.map((employee, idx) =>
      fields.map((field) =>
        field.key === "__seq__" ? csvCell({ __seq__: idx + 1 }, field) : csvCell(employee, field),
      ),
    ),
  );
}

// Sections for one employee — shared by the Full Details report and the
// single-employee Profile document.
function sectionBlocks(employee) {
  return SECTION_ORDER.map((section) => {
    const fields = EMPLOYEE_FIELDS.filter((field) => field.section === section);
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

export function exportEmployeeListPDF(employees = [], variant = "core") {
  if (variant === "core") {
    // Compact roster: one row per employee, landscape so wider text fields
    // (position, operating unit, place, email) stay readable.
    return drawReportPDF({
      fileName: listFileName("core", "pdf"),
      title: "Employee Roster",
      subtitle: reportSubtitle(),
      meta: [`Employees in Report: ${employees.length}`],
      landscape: true,
      organization: orgLabel,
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
    });
  }

  // Full Details: a section-based document per employee (never a giant
  // table). Each new employee starts on a fresh page so records never mix.
  const blocks = [];
  employees.forEach((employee, index) => {
    blocks.push({
      kind: "heading",
      text: `${index + 1}. ${employeeName(employee)}`,
      pageBreakBefore: index > 0,
    });
    blocks.push(...sectionBlocks(employee));
  });

  return drawReportPDF({
    fileName: listFileName("full", "pdf"),
    title: "Employee Roster — Full Details",
    subtitle: reportSubtitle(),
    meta: [`Employees in Report: ${employees.length}`],
    organization: orgLabel,
    blocks,
  });
}

// ─────────────────────────────────────────────────────────────
// EMPLOYEE PROFILE EXPORT (single employee)
// ─────────────────────────────────────────────────────────────

const serviceRecordsOf = (related) => related?.serviceRecords || [];
const suspensionsOf = (related) => related?.suspensions || [];

function profileFileName(employee, ext) {
  return `employee-${employee?.employee_id ?? "unknown"}-${stampDate()}.${ext}`;
}

// Field,Value rows across every available employee field, followed by the
// service-record and suspension ledgers (also as Field/Value rows).
export function exportEmployeeProfileCSV(employee, related = {}) {
  const rows = EMPLOYEE_FIELDS.map((field) => [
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
  { key: "employee_id", label: "Employee ID" },
  { key: "full_name", label: "Full Name", get: formatEmployeeName },
  { key: "last_name", label: "Last Name" },
  { key: "first_name", label: "First Name" },
  { key: "middle_name", label: "Middle Name" },
  { key: "sex", label: "Sex" },
  { key: "date_of_birth", label: "Date of Birth", pdfFormat: displayDate },
  { key: "civil_status_code", label: "Civil Status" },
  { key: "citizenship_code", label: "Citizenship" },
  { key: "tin", label: "TIN" },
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

export function exportEmployeePersonalCSV(employee) {
  const rows = PERSONAL_SECTION_FIELDS.map((field) => [
    field.label,
    csvCell(employee, field),
  ]);
  downloadCSVFile(`employee-${employee?.employee_id ?? "unknown"}-personal-${stampDate()}.csv`, ["Field", "Value"], rows);
}

// Same PERSONAL_SECTION_FIELDS as the CSV, written as a real .xlsx with a
// Field/Value header row. String cells keep identifiers (TIN, employee ID,
// mobile) as text so Excel never shows scientific notation or drops zeros.
export function exportEmployeePersonalXLSX(employee) {
  const rows = PERSONAL_SECTION_FIELDS.map((field) => [
    field.label,
    rawString(valueOf(employee, field)),
  ]);
  const ws = XLSX.utils.aoa_to_sheet([["Field", "Value"], ...rows]);
  ws["!cols"] = [{ wch: 32 }, { wch: 48 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Personal Information");
  XLSX.writeFile(
    wb,
    `employee-${employee?.employee_id ?? "unknown"}-personal-${stampDate()}.xlsx`,
  );
}

export function exportEmployeePersonalPDF(employee) {
  const blocks = [{
    kind: "fields",
    title: "Personal Information",
    fields: PERSONAL_SECTION_FIELDS.map((field) => ({
      label: field.label,
      value: field.pdfFormat ? field.pdfFormat(employee?.[field.key]) : pdfString(employee, field),
    })),
  }];
  return drawReportPDF({
    fileName: `employee-${employee?.employee_id ?? "unknown"}-personal-${stampDate()}.pdf`,
    title: "Employee Personal Information",
    subtitle: [formatEmployeeName(employee) || employee?.full_name || `Employee ${employee?.employee_id ?? ""}`.trim(), ...reportSubtitle()],
    meta: [
      `Employee ID: ${employee?.employee_id ?? "—"}`,
      `Position: ${employee?.position_title ?? "—"}`,
      `Employment Status: ${employee?.employment_status_name ?? "—"}`,
    ],
    organization: orgLabel,
    blocks,
  });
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

const serviceRecordFileName = (employee, ext) => {
  const name = String(
    [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") ||
      employee?.full_name ||
      `Employee ${employee?.employee_id ?? ""}`,
  )
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/\s+/g, "_");
  return `${name}_Service_Records.${ext}`;
};

export function exportEmployeeServiceRecordsCSV(employee, serviceRecords = []) {
  downloadCSVFile(serviceRecordFileName(employee, "csv"), SERVICE_RECORD_HEADERS, serviceRecords.map(serviceRecordRow));
}

export function exportEmployeeServiceRecordsPDF(employee, serviceRecords = []) {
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

  return drawReportPDF({
    fileName: serviceRecordFileName(employee, "pdf"),
    title: "Employee Service Records",
    subtitle: [name, ...reportSubtitle()],
    meta: [`Total Records: ${serviceRecords.length}`],
    organization: orgLabel,
    blocks,
  });
}

// Suspension Records
const SUSPENSION_HEADERS = ["No.", "Start Date", "End Date", "Remarks", "Status"];

export function exportEmployeeSuspensionRecordsCSV(employee, suspensionRecords = []) {
  const rows = [SUSPENSION_HEADERS];
  suspensionRecords.forEach((suspension, index) => {
    rows.push([
      index + 1,
      suspension.start_date || "",
      suspension.end_date || "",
      suspension.remarks || "",
      suspension.status || "",
    ]);
  });
  downloadCSVFile(`employee-${employee?.employee_id ?? "unknown"}-suspensions-${stampDate()}.csv`, [], rows);
}

export function exportEmployeeSuspensionRecordsPDF(employee, suspensionRecords = []) {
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

  return drawReportPDF({
    fileName: `employee-${employee?.employee_id ?? "unknown"}-suspensions-${stampDate()}.pdf`,
    title: "Employee Suspension Records",
    subtitle: [name, ...reportSubtitle()],
    meta: [`Total Records: ${suspensionRecords.length}`],
    organization: orgLabel,
    blocks,
  });
}

export { exportFullDetailsXLSX, exportEmployeeDataOnlyXLSX };
