import * as XLSX from "xlsx";
import { formatDisplayDate } from "./date.js";
import { fetchTemplateBuffer, saveBytes } from "./templateXLSX.js";
import { showError } from "./toast.js";
import {
  PERSONAL_XLSX_TEMPLATE_NAME,
  buildPersonalXLSX,
  buildXLSXTable,
  employeeListFileName,
  profileFileName,
} from "./employeeExport.js";
import {
  SERVICE_RECORD_TEMPLATE_NAME,
  buildServiceRecordXLSX,
} from "./exportServiceRecordXLSX.js";
import {
  LEAVE_RECORD_XLSX_TEMPLATE,
  buildLeaveRecordXLSX,
} from "./leaveRecordExport.js";
import { mergeWorkbooks } from "./mergeWorkbooks.js";
import { formatEmployeeName } from "./display.js";

// The Employee Profile's "All Data" workbook and the Employees page's
// "Full Employee Data" workbook: the four profile documents themselves,
// one sheet each — the Personal Information letterhead, the official
// Service Record form, the Suspension Records letterhead, then the
// Leave Records document.
//
// Each sheet is built by that document's own builder and then merged into
// one workbook, so the layouts do not drift from the single-document
// exports, and the list export is the same documents as the Full Employee
// Data PDF, sheet after sheet.

const PERSONAL_SHEET = "Personal Information";
const SERVICE_SHEET = "Service Record";
const SUSPENSION_SHEET = "Suspension Records";
const LEAVE_SHEET = "Leave Records";
const SUSPENSION_HEADERS = [
  "NO.",
  "START DATE",
  "END DATE",
  "REMARKS",
  "STATUS",
];

// The Suspension Records document, on the same letterhead as the
// suspension PDF: the employee details, then the suspension ledger. The
// employee id is a key, not printed data — it is left out here for the same
// reason every other document omits it.
export async function buildSuspensionXLSX(
  templateBytes,
  employee,
  suspensions = [],
) {
  const rows = [
    { section: "EMPLOYEE" },
    ["Name", formatEmployeeName(employee) || employee?.full_name || ""],
    ["Position", employee?.position_title ?? ""],
    ["Plantilla Item No.", employee?.plantilla_item_no ?? ""],
    { section: "SUSPENSION RECORDS" },
  ];

  if (suspensions.length === 0) {
    rows.push(["Suspension Records", "No suspension records on file."]);
  } else {
    rows.push({ table: SUSPENSION_HEADERS });
    suspensions.forEach((suspension, index) => {
      rows.push({
        row: [
          index + 1,
          formatDisplayDate(suspension.start_date),
          suspension.end_date ? formatDisplayDate(suspension.end_date) : "",
          suspension.remarks || "",
          suspension.status || "",
        ],
      });
    });
  }

  return buildXLSXTable(templateBytes, rows);
}

// One employee's four documents as four single-sheet workbooks, in the
// order the profile prints them. The building blocks every workbook below
// joins, so the Personal Information, Service Record, Suspension and
// Leave Records sheets are always the very documents
// the single-document exports write.
export async function profileDocumentSheets(
  employee,
  related = {},
  { templateBytes = {} } = {},
) {
  const personalTemplate =
    templateBytes.personal ??
    (await fetchTemplateBuffer(PERSONAL_XLSX_TEMPLATE_NAME));
  const serviceTemplate =
    templateBytes.service ??
    (await fetchTemplateBuffer(SERVICE_RECORD_TEMPLATE_NAME));
  const personal = await buildPersonalXLSX(personalTemplate, employee);
  const service = await buildServiceRecordXLSX(
    serviceTemplate,
    employee,
    related.serviceRecords || [],
    related.details ?? null,
  );
  const suspension = await buildSuspensionXLSX(
    personalTemplate,
    employee,
    related.suspensions || [],
  );
  const leaveTemplate =
    templateBytes.leave ??
    (await fetchTemplateBuffer(LEAVE_RECORD_XLSX_TEMPLATE));
  const leave = await buildLeaveRecordXLSX(
    leaveTemplate,
    employee,
    related.leaveRecords || [],
    (related.leaveDetails ?? related.details) ?? null,
  );

  return [
    { name: PERSONAL_SHEET, bytes: personal },
    { name: SERVICE_SHEET, bytes: service },
    { name: LEAVE_SHEET, bytes: leave },
    { name: SUSPENSION_SHEET, bytes: suspension },
  ];
}

// The very bytes the download writes — pure, so the workbook can be checked
// in Node without a browser.
export async function buildProfileAllDataXLSX(
  employee,
  related = {},
  { templateBytes = {} } = {},
) {
  return mergeWorkbooks(
    await profileDocumentSheets(employee, related, { templateBytes }),
  );
}

// The Full Employee Data workbook (the Employees page's export button): the
// profile's four documents for every picked employee, in the picked order —
// the same documents, in the same order, as the Full Employee Data PDF.
//
// `related.serviceRecords`, `related.suspensions` and `related.leaveRecords`
// are keyed by employee id — the shape the page fetches them in for the
// PDF — so both formats carry exactly the same histories.
export async function buildFullEmployeeDataXLSX(
  employees = [],
  related = {},
  { templateBytes = {} } = {},
) {
  const documents = [];

  for (const [index, employee] of employees.entries()) {
    const employeeId = employee.employee_id;
    const sheets = await profileDocumentSheets(
      employee,
      {
        serviceRecords: related.serviceRecords?.[employeeId] ?? [],
        suspensions: related.suspensions
          ? related.suspensions[employeeId] ?? []
          : employee.suspension ?? [],
        leaveRecords: related.leaveRecords?.[employeeId] ?? [],
      },
      { templateBytes },
    );

    // A workbook's sheet names must be unique: one employee keeps the
    // documents' own names, several are numbered in the order they print.
    const prefix = employees.length > 1 ? `${index + 1}. ` : "";
    documents.push(
      ...sheets.map((sheet) => ({ ...sheet, name: `${prefix}${sheet.name}` })),
    );
  }

  if (documents.length === 0) {
    throw new Error("No employee data to export.");
  }

  return mergeWorkbooks(documents);
}

export async function exportFullEmployeeDataXLSX(
  employees = [],
  related = {},
) {
  if (!employees || employees.length === 0) {
    showError("No employee data available for export.", { key: "export" });
    return null;
  }

  try {
    const bytes = await buildFullEmployeeDataXLSX(employees, related);
    const fileName = employeeListFileName("full", "xlsx");
    saveBytes(bytes, fileName);

    // The written workbook is returned so the audit log can retain the exact
    // file the user received.
    return { bytes, fileName };
  } catch (error) {
    console.error("Full Employee Data XLSX export failed:", error);
    showError("Could not export full employee data. Please try again.", { key: "export" });
    return null;
  }
}

export async function exportEmployeeProfileXLSX(employee, related = {}) {
  if (!employee) {
    showError("Employee data is unavailable for export.", { key: "export" });
    return null;
  }

  try {
    const bytes = await buildProfileAllDataXLSX(employee, related);
    const fileName = profileFileName(employee, "xlsx");
    saveBytes(bytes, fileName);

    // The written workbook is returned so the audit log can retain the exact
    // file the user received.
    return { bytes, fileName };
  } catch (error) {
    console.error("Profile XLSX export failed:", error);
    showError("Could not export employee profile data. Please try again.", { key: "export" });
    return null;
  }
}

// Every sheet's own cells, tab by tab — the preview shows the very
// worksheets the download writes.
export function workbookSheetsPreview(bytes) {
  const workbook = XLSX.read(bytes, { type: "array" });

  return {
    sheets: workbook.SheetNames.map((name) => ({
      name,
      rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], {
        header: 1,
        blankrows: false,
        defval: "",
      }),
      startRow: 1,
    })),
  };
}

// The preview shows the merged workbook's own sheets and cells, tab by tab.
export async function profileAllDataXlsxPreview(
  employee,
  related = {},
  options = {},
) {
  return workbookSheetsPreview(
    await buildProfileAllDataXLSX(employee, related, options),
  );
}

export async function fullEmployeeDataXlsxPreview(
  employees = [],
  related = {},
  options = {},
) {
  return workbookSheetsPreview(
    await buildFullEmployeeDataXLSX(employees, related, options),
  );
}
