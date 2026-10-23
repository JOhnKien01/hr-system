import * as XLSX from "xlsx";
import { formatDisplayDate } from "./date.js";
import { fetchTemplateBuffer, saveBytes } from "./templateXLSX.js";
import {
  PERSONAL_XLSX_TEMPLATE_NAME,
  buildPersonalXLSX,
  buildXLSXTable,
  profileFileName,
} from "./employeeExport.js";
import {
  SERVICE_RECORD_TEMPLATE_NAME,
  buildServiceRecordXLSX,
} from "./exportServiceRecordXLSX.js";
import { mergeWorkbooks } from "./mergeWorkbooks.js";
import { formatEmployeeName } from "./display.js";

// The Employee Profile's "All Data" workbook: the three profile documents
// themselves, one sheet each — the Personal Information letterhead, the
// official Service Record form, then the Suspension Records letterhead.
// Each sheet is built by that document's own builder and then merged into
// one workbook, so the layouts do not drift from the single-document
// exports.

const PERSONAL_SHEET = "Personal Information";
const SERVICE_SHEET = "Service Record";
const SUSPENSION_SHEET = "Suspension Records";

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

// The very bytes the download writes — pure, so the workbook can be checked
// in Node without a browser.
export async function buildProfileAllDataXLSX(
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

  return mergeWorkbooks([
    { name: PERSONAL_SHEET, bytes: personal },
    { name: SERVICE_SHEET, bytes: service },
    { name: SUSPENSION_SHEET, bytes: suspension },
  ]);
}

export async function exportEmployeeProfileXLSX(employee, related = {}) {
  if (!employee) {
    alert("No employee data available for export.");
    return;
  }

  try {
    saveBytes(
      await buildProfileAllDataXLSX(employee, related),
      profileFileName(employee, "xlsx"),
    );
  } catch (error) {
    console.error("Profile XLSX export failed:", error);
    alert("Unable to export. Please try again.");
  }
}

// The preview shows the merged workbook's own sheets and cells, tab by tab.
export async function profileAllDataXlsxPreview(employee, related = {}, options = {}) {
  const bytes = await buildProfileAllDataXLSX(employee, related, options);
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
