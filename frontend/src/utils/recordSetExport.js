// The Service Record and Leave Record exports for MORE THAN ONE employee.
//
// Each employee keeps the very form the single-employee export writes:
// one PDF per employee, joined into one document, or one worksheet per
// employee in one workbook. Nothing is re-drawn here — the per-employee
// builders own the layout, and the merges keep every page/sheet as built.

import { savePDFBlob } from "./exportFile.js";
import { fetchTemplateBuffer, saveBytes } from "./templateXLSX.js";
import { mergePDFBlobs } from "./mergePDF.js";
import { mergeWorkbooks } from "./mergeWorkbooks.js";
// The PDF builder and the workbook builder use DIFFERENT official templates,
// and both modules export a constant called SERVICE_RECORD_TEMPLATE_NAME.
// Loading the workbook's .xlsx through PDFDocument.load fails with "No PDF
// header found", so keep the two names distinct here.
import {
  SERVICE_RECORD_TEMPLATE_NAME as SERVICE_RECORD_PDF_TEMPLATE,
  buildServiceRecordPDF,
} from "./serviceRecordForm.js";
import {
  SERVICE_RECORD_TEMPLATE_NAME as SERVICE_RECORD_XLSX_TEMPLATE,
  buildServiceRecordXLSX,
} from "./exportServiceRecordXLSX.js";
import {
  LEAVE_RECORD_PDF_TEMPLATE,
  LEAVE_RECORD_XLSX_TEMPLATE,
  buildLeaveRecordPDF,
  buildLeaveRecordXLSX,
  leaveRecordFileName,
  leaveRecordYear,
} from "./leaveRecordExport.js";
import { serviceRecordFileName } from "./employeeExport.js";
import { formatEmployeeName } from "./display.js";

// Excel caps a sheet name at 31 characters, and names must be unique — the
// ordinal guarantees both while keeping each sheet identifiable.
const SHEET_NAME_LIMIT = 31;

// How many employee forms an on-screen preview builds. The download always
// carries every employee; the preview stops here because past a few dozen
// forms the browser has to build and hold tens of megabytes and the PDF
// viewer cannot open the result reliably.
export const PREVIEW_FORM_LIMIT = 25;

// Why the preview has fewer forms than the download will, for the form the
// user is looking at. Empty when the preview shows the whole set.
function previewNote(shown, total) {
  if (shown >= total) return "";

  return `Preview shows the first ${shown} of ${total} employee forms. Downloading will include all ${total}.`;
}

// One employee keeps the document's own sheet name; several are numbered and
// named after the employee, which fits inside Excel's limit where the document
// name plus a full name would not.
function sheetName(employee, index, total, documentName) {
  if (total === 1) return documentName;

  const name =
    formatEmployeeName(employee) ||
    employee?.full_name ||
    `Employee ${index + 1}`;

  return `${index + 1}. ${name}`.slice(0, SHEET_NAME_LIMIT);
}

function recordsFor(recordsById, employee) {
  return recordsById?.[employee.employee_id] ?? [];
}

// Reports each finished form to the caller's progress handler, if any.
// The third argument tells the caller which phase the count belongs to: a
// multi-employee preview first loads the histories, then draws the forms.
function reportProgress(onProgress, done, total) {
  onProgress?.(done, total, "building");
}

// One file per export: a single employee keeps that document's own filename
// (the name the profile exports write); several are named by the count.
function setFileName(documentName, employees, ext, singleName) {
  if (employees.length === 1) return singleName(employees[0], ext);

  return `${documentName}_${employees.length}_Employees.${ext}`;
}

const serviceSetFileName = (employees, ext) =>
  setFileName("Service_Records", employees, ext, serviceRecordFileName);

const leaveSetFileName = (employees, ext) =>
  setFileName("Leave_Records", employees, ext, leaveRecordFileName);

// ─────────────────────────────────────────────────────────────
// SERVICE RECORDS
// ─────────────────────────────────────────────────────────────

export async function buildServiceRecordSetPDF(
  employees = [],
  recordsById = {},
  { templateBytes = null, onProgress } = {},
) {
  if (employees.length === 0) return null;

  const template =
    templateBytes ?? (await fetchTemplateBuffer(SERVICE_RECORD_PDF_TEMPLATE));

  const blobs = [];
  for (const [index, employee] of employees.entries()) {
    blobs.push(
      await buildServiceRecordPDF(
        employee,
        recordsFor(recordsById, employee),
        {},
        { templateBytes: template },
      ),
    );
    reportProgress(onProgress, index + 1, employees.length);
  }

  return mergePDFBlobs(blobs);
}

// The previewed document: the first PREVIEW_FORM_LIMIT employees' forms,
// plus a note saying how many the download will really hold.
export async function buildServiceRecordSetPreview(
  employees = [],
  recordsById = {},
  { limit = PREVIEW_FORM_LIMIT, ...options } = {},
) {
  if (employees.length === 0) return null;

  const shown = employees.slice(0, limit);
  const blob = await buildServiceRecordSetPDF(shown, recordsById, options);

  return blob
    ? {
        blob,
        note: previewNote(shown.length, employees.length),
        shown: shown.length,
        total: employees.length,
      }
    : null;
}

export async function exportServiceRecordSetPDF(
  employees = [],
  recordsById = {},
  { save = true } = {},
) {
  const blob = await buildServiceRecordSetPDF(employees, recordsById);
  if (!blob) return null;

  if (save) {
    const saved = await savePDFBlob(
      blob,
      serviceSetFileName(employees, "pdf"),
    );
    if (saved === "canceled") return null;
  }

  return blob;
}

export async function buildServiceRecordSetXLSX(
  employees = [],
  recordsById = {},
  { templateBytes = null, onProgress } = {},
) {
  if (employees.length === 0) return null;

  const template =
    templateBytes ?? (await fetchTemplateBuffer(SERVICE_RECORD_XLSX_TEMPLATE));

  const documents = [];
  for (const [index, employee] of employees.entries()) {
    documents.push({
      name: sheetName(employee, index, employees.length, "Service Record"),
      bytes: await buildServiceRecordXLSX(
        template,
        employee,
        recordsFor(recordsById, employee),
        null,
      ),
    });
    reportProgress(onProgress, index + 1, employees.length);
  }

  return mergeWorkbooks(documents);
}

// The previewed workbook: the first PREVIEW_FORM_LIMIT employees' sheets,
// plus the same note the PDF preview carries.
export async function buildServiceRecordSetXLSXPreview(
  employees = [],
  recordsById = {},
  { limit = PREVIEW_FORM_LIMIT, ...options } = {},
) {
  if (employees.length === 0) return null;

  const shown = employees.slice(0, limit);
  const bytes = await buildServiceRecordSetXLSX(shown, recordsById, options);

  return bytes
    ? {
        bytes,
        note: previewNote(shown.length, employees.length),
        shown: shown.length,
        total: employees.length,
      }
    : null;
}

export async function exportServiceRecordSetXLSX(
  employees = [],
  recordsById = {},
) {
  const bytes = await buildServiceRecordSetXLSX(employees, recordsById);
  if (!bytes) return null;
  const fileName = serviceSetFileName(employees, "xlsx");
  saveBytes(bytes, fileName);

  return { bytes, fileName };
}

// ─────────────────────────────────────────────────────────────
// LEAVE RECORDS
// ─────────────────────────────────────────────────────────────

// For a specific year, keep only the employees who have at least one leave
// row in that year. Employees with no row for the year are left out of the
// set instead of producing a blank form. "all" keeps everyone.
export function leaveRecordSetForYear(employees = [], recordsById = {}, year = "all") {
  if (!year || year === "all") return { employees, skipped: 0 };
  const selectedYear = String(year);
  const eligible = employees.filter((employee) =>
    recordsFor(recordsById, employee).some(
      (record) => leaveRecordYear(record) === selectedYear,
    ),
  );
  return { employees: eligible, skipped: employees.length - eligible.length };
}

function leaveYearNote(skipped, year) {
  if (!skipped) return "";
  return `${skipped} employee${skipped === 1 ? "" : "s"} with no leave records in ${year} ${skipped === 1 ? "was" : "were"} left out.`;
}

export async function buildLeaveRecordSetPDF(
  employees = [],
  recordsById = {},
  { templateBytes = null, onProgress, year = "all" } = {},
) {
  const { employees: rows } = leaveRecordSetForYear(employees, recordsById, year);
  if (rows.length === 0) return null;

  const template =
    templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_PDF_TEMPLATE));

  const blobs = [];
  for (const [index, employee] of rows.entries()) {
    blobs.push(
      await buildLeaveRecordPDF(
        template,
        employee,
        recordsFor(recordsById, employee),
        null,
        { year },
      ),
    );
    reportProgress(onProgress, index + 1, rows.length);
  }

  return mergePDFBlobs(blobs);
}

// The previewed document: the first PREVIEW_FORM_LIMIT employees' leave
// records, plus a note saying how many the download will really hold.
export async function buildLeaveRecordSetPreview(
  employees = [],
  recordsById = {},
  { limit = PREVIEW_FORM_LIMIT, ...options } = {},
) {
  if (employees.length === 0) return null;

  const { employees: eligible, skipped } = leaveRecordSetForYear(
    employees,
    recordsById,
    options.year,
  );
  if (eligible.length === 0) {
    return {
      blob: null,
      empty: true,
      message: `No selected employee has leave records for ${options.year}. Pick another year or All years.`,
      note: leaveYearNote(skipped, options.year),
      shown: 0,
      total: 0,
    };
  }

  const shown = eligible.slice(0, limit);
  const blob = await buildLeaveRecordSetPDF(shown, recordsById, options);
  const notes = [
    leaveYearNote(skipped, options.year),
    previewNote(shown.length, eligible.length),
  ].filter(Boolean);

  return blob
    ? {
        blob,
        note: notes.join(" "),
        shown: shown.length,
        total: eligible.length,
      }
    : null;
}

export async function exportLeaveRecordSetPDF(
  employees = [],
  recordsById = {},
  { save = true, year = "all" } = {},
) {
  const { employees: eligible } = leaveRecordSetForYear(employees, recordsById, year);
  if (eligible.length === 0) return null;

  const blob = await buildLeaveRecordSetPDF(eligible, recordsById, { year });
  if (!blob) return null;

  if (save) {
    const saved = await savePDFBlob(blob, leaveSetFileName(eligible, "pdf"));
    if (saved === "canceled") return null;
  }

  return blob;
}

export async function buildLeaveRecordSetXLSX(
  employees = [],
  recordsById = {},
  { templateBytes = null, onProgress, year = "all" } = {},
) {
  const { employees: rows } = leaveRecordSetForYear(employees, recordsById, year);
  if (rows.length === 0) return null;

  const template =
    templateBytes ?? (await fetchTemplateBuffer(LEAVE_RECORD_XLSX_TEMPLATE));

  const documents = [];
  for (const [index, employee] of rows.entries()) {
    documents.push({
      name: sheetName(employee, index, rows.length, "Leave Record"),
      bytes: await buildLeaveRecordXLSX(
        template,
        employee,
        recordsFor(recordsById, employee),
        null,
        { year },
      ),
    });
    reportProgress(onProgress, index + 1, rows.length);
  }

  return mergeWorkbooks(documents);
}

// The previewed workbook: the first PREVIEW_FORM_LIMIT employees' sheets.
export async function buildLeaveRecordSetXLSXPreview(
  employees = [],
  recordsById = {},
  { limit = PREVIEW_FORM_LIMIT, ...options } = {},
) {
  if (employees.length === 0) return null;

  const { employees: eligible, skipped } = leaveRecordSetForYear(
    employees,
    recordsById,
    options.year,
  );
  if (eligible.length === 0) {
    return {
      bytes: null,
      empty: true,
      message: `No selected employee has leave records for ${options.year}. Pick another year or All years.`,
      note: leaveYearNote(skipped, options.year),
      shown: 0,
      total: 0,
    };
  }

  const shown = eligible.slice(0, limit);
  const bytes = await buildLeaveRecordSetXLSX(shown, recordsById, options);
  const notes = [
    leaveYearNote(skipped, options.year),
    previewNote(shown.length, eligible.length),
  ].filter(Boolean);

  return bytes
    ? {
        bytes,
        note: notes.join(" "),
        shown: shown.length,
        total: eligible.length,
      }
    : null;
}

export async function exportLeaveRecordSetXLSX(
  employees = [],
  recordsById = {},
  { year = "all" } = {},
) {
  const { employees: eligible } = leaveRecordSetForYear(employees, recordsById, year);
  if (eligible.length === 0) return null;

  const bytes = await buildLeaveRecordSetXLSX(eligible, recordsById, { year });
  if (!bytes) return null;
  const fileName = leaveSetFileName(eligible, "xlsx");
  saveBytes(bytes, fileName);

  return { bytes, fileName };
}
