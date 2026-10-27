// ---------------------------------------------------------------
// Export audit helper.
//
// Every employee-data export calls logEmployeeExport AFTER its file has been
// written. The call sends the file's exact bytes, so the Export Logs tab can
// offer the same document again later instead of regenerating it.
//
// Logging is best-effort: a failed audit write never blocks or breaks the
// export the user already received, but it is surfaced (warning toast plus
// console) rather than silently disappearing.
// ---------------------------------------------------------------

import {
  createExportLog,
  createRequestKey,
  blobToBase64,
} from "../api/auditHistoryApi";
import { formatEmployeeName } from "./display";
import { showWarning } from "./toast";

// Keep these labels in step with the backend's accepted section list
// (backend/controllers/auditHistoryController.js). They are workspace names,
// not employee data.
export const EXPORT_SECTIONS = {
  personal: "Personal Information",
  plantilla: "Plantilla Information",
  employment: "Employment Information",
  position: "Position Information",
  assignment: "Assignment Information",
  career: "Career / Service Information",
  appointment: "Appointment and Employment",
  contract: "Contract Information",
  service: "Service Records",
  suspension: "Suspension Records",
  roster: "Employee Roster",
  archived: "Archived Employee Records",
  trashed: "Trashed Employee Records",
};

// The employee references an export log carries: the DB id plus the item
// number shown in the file. Display names are resolved again by the backend.
export function toEmployeeRefs(employees = []) {
  return (Array.isArray(employees) ? employees : [])
    .map((employee) => {
      const employeeId = Number(employee?.employee_id ?? employee?.id);
      if (!Number.isInteger(employeeId) || employeeId <= 0) return null;

      return {
        employeeId,
        name:
          formatEmployeeName(employee) ||
          String(employee?.full_name || "").trim(),
        plantillaItemNo: String(
          employee?.plantilla_item_no ?? employee?.employeeNo ?? "",
        ).trim(),
      };
    })
    .filter(Boolean);
}

function asBlob(file) {
  if (!file) return null;
  if (file instanceof Blob) return file;
  if (file instanceof ArrayBuffer) {
    return new Blob([file], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  if (ArrayBuffer.isView(file)) {
    return new Blob([file], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  return null;
}

/**
 * Records one successful export.
 *
 * @param {object}   options
 * @param {string}   options.exportType  e.g. "Employee List — Full Employee Data"
 * @param {string}   options.format      "PDF" | "XLSX" | "CSV"
 * @param {Array}    options.employees   the employees the file actually covered
 * @param {string[]} options.sections    the data sections the file carried
 * @param {string}   options.fileName    the exact download filename
 * @param {Blob|Uint8Array|ArrayBuffer} options.fileBlob  the exact written file
 * @param {string}   [options.requestKey]
 * @returns {Promise<object|null>} the stored log row, or null when unavailable
 */
export async function logEmployeeExport({
  exportType,
  format,
  employees = [],
  sections = [],
  fileName,
  fileBlob,
  requestKey,
}) {
  const refs = toEmployeeRefs(employees);
  if (!exportType || refs.length === 0) return null;

  try {
    const blob = asBlob(fileBlob);
    const fileBase64 = blob ? await blobToBase64(blob) : undefined;

    return await createExportLog({
      exportType,
      exportFormat: String(format || "").toUpperCase(),
      employees: refs,
      dataSections: sections,
      fileName: fileName || undefined,
      fileBase64,
      fileRetained: Boolean(blob),
      requestKey: requestKey || createRequestKey("export"),
    });
  } catch (error) {
    console.error("Export audit log could not be saved:", error);
    showWarning(
      "The export was downloaded, but its audit log could not be saved.",
      { key: "export-audit" },
    );
    return null;
  }
}
