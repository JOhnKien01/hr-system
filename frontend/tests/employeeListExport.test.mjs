import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import JSZip from "jszip";
import * as XLSX from "xlsx";
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import {
  EMPLOYEE_FIELDS,
  employeeListCsvContent,
  exportEmployeeListCSV,
  exportEmployeeListPDF,
} from "../src/utils/employeeExport.js";
import { subscribeToasts } from "../src/utils/toast.js";
import {
  FULL_DETAILS_COLUMNS,
  buildFullDetailsXLSX,
} from "../src/utils/exportXLSX.js";
import { buildEmployeeDataOnlyXLSX } from "../src/utils/exportEmployeeDataOnlyXLSX.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf")
);
const DATA_ONLY_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "employee_data_only_template_xlsx.xlsx")
);
const DATA_ONLY_CSV_TEMPLATE = fs.readFileSync(
  path.join(here, "..", "public", "templates", "employee_data_only_template_csv.csv"),
  "utf8"
);

// A record shaped exactly like the one the employee API returns.
const EMPLOYEE = {
  employee_id: 2843,
  official_employment_id: 91,
  first_name: "Juan",
  middle_name: "Santos",
  last_name: "Dela Cruz",
  full_name: "Juan Santos Dela Cruz",
  sex: "Male",
  date_of_birth: "1990-04-12",
  civil_status_code: "Married",
  citizenship_code: "Filipino",
  tin: "123456789",
  email_address: "juan.delacruz@dotr.gov.ph",
  mobile_number: "09171234567",
  residential_address: "12 Baguio City",
  employment_type: "Official",
  employment_status_name: "Permanent",
  employment_status_id: 3,
  eligibility: "Career Eligible",
  origin_appointment: "2015-01-06",
  salary: 30000,
  step: 1,
  separation_date: null,
  separation_cause: null,
  position_id: 77,
  position_title: "Administrative Assistant",
  position_code: "DOTrB-ENG2",
  plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017",
  plantilla_id: 66,
  item_number: "66",
  plantilla_year: "2017",
  salary_grade: "12",
  position_level_name: "Technical",
  position_level_code: "T",
  designation: "Administrative Assistant",
  p_pa_attribute: "1",
  operating_unit_name: "Cordillera Administrative Region",
  operating_unit_id: 5,
  place_name: "Baguio City",
  place_id: 12,
  area_name: "Cordillera",
  area_code: "R",
  area_type_name: "Regional",
  area_type_code: "R",
  last_promotion: "2020-01-06",
  last_promotion_designation: "Administrative Officer I",
  suspension: [
    {
      suspension_id: 4,
      start_date: "2023-05-01",
      end_date: "2023-05-15",
      remarks: "Under investigation",
    },
  ],
};

const EMPLOYEES = [EMPLOYEE, { ...EMPLOYEE, employee_id: 2844, first_name: "Ana", last_name: "Cruz" }];

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// Every page text of a PDF, decoded from its content streams. pdf-lib writes
// text as hex strings, so those are turned back into characters.
async function pageText(doc, index) {
  const page = doc.getPage(index);
  const resolved = doc.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];

  let text = "";

  for (const ref of refs) {
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;

    text += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
  }

  return text.replace(/<([0-9A-Fa-f\s]+)>\s*Tj/g, (_, hex) => {
    const clean = hex.replace(/\s+/g, "");
    let out = "";
    for (let i = 0; i < clean.length; i += 2) {
      out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
    return out;
  });
}

// ── Employee Data Only ────────────────────────────────────────────────────

test("the Employee Data Only CSV uses the official template's columns", () => {
  const templateHeader = DATA_ONLY_CSV_TEMPLATE.trim().split(",");
  const { headers, rows } = employeeListCsvContent(EMPLOYEES, "core");

  assert.deepEqual(headers, templateHeader);
  assert.equal(rows.length, EMPLOYEES.length);

  // One row per employee, in the list's order.
  assert.equal(rows[0][headers.indexOf("EMPLOYEE NAME")], "Dela Cruz Juan Santos");
  assert.equal(rows[1][headers.indexOf("EMPLOYEE NAME")], "Cruz Ana Santos");
  assert.equal(rows[0][headers.indexOf("No.")], "1");
  assert.equal(rows[1][headers.indexOf("No.")], "2");
  assert.equal(rows[0][headers.indexOf("POSITION TITLE")], "Administrative Assistant");
  assert.equal(rows[0][headers.indexOf("PLANTILLA ITEM NUMBER")], '="OSEC-DOTrB-ENG2-66-2017"');
});

test("the Employee Data Only PDF is a roster on the letterhead", async () => {
  const blob = await exportEmployeeListPDF(EMPLOYEES, "core", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });

  assert.ok(blob instanceof Blob, "export must be a Blob");
  assert.equal(blob.type, "application/pdf");

  const doc = await PDFDocument.load(await bytesOf(blob));
  const { width, height } = doc.getPage(0).getSize();
  assert.ok(width < height, "the letterhead is portrait");

  // The letterhead's logos travel with the page.
  const xObjects = doc.getPage(0).node.Resources()?.lookup(PDFName.of("XObject"));
  let logos = 0;
  for (const [, ref] of xObjects?.entries() ?? []) {
    const stream = doc.context.lookup(ref);
    if (stream?.dict?.get(PDFName.of("Subtype"))?.toString() === "/Image") logos += 1;
  }
  assert.ok(logos >= 1, "the export must carry the letterhead logo");

  const text = await pageText(doc, 0);
  assert.ok(text.includes("Dela Cruz"), "the employee name must be printed");
  assert.ok(text.includes("Administrative Assistant"), "the position must be printed");
  // The table's name is plain bold text, not a band.
  assert.ok(text.includes("EMPLOYEE DATA"), "the roster table must be titled");
});

test("the Employee Data Only XLSX is the official fixed-width template", async () => {
  const bytes = await buildEmployeeDataOnlyXLSX(DATA_ONLY_TEMPLATE_BYTES, EMPLOYEES);
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");

  // The template's own header row, then one row per employee.
  const text = (ref) =>
    new RegExp(`<c r="${ref}"[^>]*>(?:<is><t[^>]*>([^<]*)</t></is>|<v>([^<]*)</v>)`).exec(xml);

  assert.ok(text("A2"), "the first data row must exist");
  assert.ok(xml.includes("Administrative Assistant"), "the position must be written");
  assert.ok(xml.includes("Dela Cruz"), "the employee name must be written");

  // The template carries the frozen header row and the column filters.
  assert.ok(xml.includes("<pane"), "the header row must stay frozen");
  assert.ok(xml.includes("<autoFilter"), "the columns must stay filterable");
});

// ── Full Employee Data ────────────────────────────────────────────────────

test("the Full Employee Data CSV carries every field of the employee model", () => {
  const { headers, rows } = employeeListCsvContent(EMPLOYEES, "full");

  // Every catalog field has a column, in the catalog's order — the employee
  // id is the one field that is not printed.
  assert.deepEqual(
    headers,
    EMPLOYEE_FIELDS.map((field) => field.label).filter(
      (label) => label !== "Employee ID",
    ),
  );
  assert.equal(rows.length, EMPLOYEES.length);
  assert.equal(rows[0].length, headers.length);

  const valueOf = (label) => {
    const index = headers.indexOf(label);
    return index === -1 ? undefined : rows[0][index];
  };

  assert.equal(valueOf("Full Name"), "Dela Cruz Juan Santos");
  assert.equal(valueOf("Position Title"), "Administrative Assistant");
  assert.equal(valueOf("Operating Unit"), "Cordillera Administrative Region");
  assert.equal(valueOf("Latest Suspension Start"), "2023-05-01");
  assert.equal(valueOf("Latest Suspension Remarks"), "Under investigation");
  // Codes stay Excel-safe text, like every other identifier.
  assert.equal(valueOf("Area Type Code"), '="R"');
  assert.equal(valueOf("Position Level Code"), '="T"');
  assert.equal(valueOf("Plantilla ID"), '="66"');
});

test("the Full Employee Data PDF is a section-based report per employee", async () => {
  const blob = await exportEmployeeListPDF(EMPLOYEES, "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));

  // Every employee gets its own pages — the record is never mixed with the
  // next one's.
  assert.ok(doc.getPageCount() >= EMPLOYEES.length);

  // The sections run across the pages of one employee's record.
  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    text += await pageText(doc, index);
  }

  assert.ok(text.includes("PERSONAL INFORMATION"), "the personal section must be printed");
  assert.ok(text.includes("EMPLOYMENT INFORMATION"), "the employment section must be printed");
  assert.ok(text.includes("POSITION INFORMATION"), "the position section must be printed");
  assert.ok(text.includes("ASSIGNMENT INFORMATION"), "the assignment section must be printed");
  assert.ok(
    text.includes("CAREER / SERVICE INFORMATION"),
    "the career section must be printed",
  );
  assert.ok(text.includes("Dela Cruz"), "the employee name must be printed");
  assert.ok(text.includes("Administrative Assistant"), "the position must be printed");
  assert.ok(text.includes("Under investigation"), "the suspension must be printed");
});

test("the Full Employee Data XLSX groups the fields, filters and freezes", async () => {
  const bytes = await buildFullDetailsXLSX(EMPLOYEES);
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");

  // The freeze pane and the filters must reach the file.
  assert.ok(xml.includes("<pane"), "the header rows must stay frozen");
  assert.ok(xml.includes("state=\"frozen\""), "the pane must be a frozen pane");
  assert.ok(xml.includes("<autoFilter"), "the columns must stay filterable");

  // The workbook's own cells: the section row, then the data.
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const header = XLSX.utils.sheet_to_json(sheet, { header: 1 });

  assert.ok(header[0].includes("PLANTILLA ITEM NUMBER"), "the columns must be headed");
  assert.ok(header[1].includes("Personal Information"), "the fields must be grouped by section");
  assert.ok(header[1].includes("Career / Service Information"), "every section must be there");
  assert.ok(
    header[0].includes("LATEST SUSPENSION REMARKS"),
    "the suspension fields must be exported",
  );

  // The data row carries the record's own values.
  const row = header[2];
  assert.equal(row[header[0].indexOf("FULL NAME")], "Dela Cruz Juan Santos");
  assert.equal(row[header[0].indexOf("LATEST SUSPENSION REMARKS")], "Under investigation");
  assert.equal(row[header[0].indexOf("AREA TYPE CODE")], "R");
});

test("both full exports carry the same fields — no silent omissions", () => {
  // The employee id is a key, not printed data — it is left out of both.
  const catalogKeys = EMPLOYEE_FIELDS.map((field) => field.key)
    .filter((key) => key !== "employee_id")
    .sort();
  const xlsxKeys = FULL_DETAILS_COLUMNS.map((column) => column.key)
    .filter((key) => key !== "__seq__")
    .sort();

  assert.deepEqual(
    xlsxKeys,
    catalogKeys,
    "the XLSX columns and the CSV/PDF catalog must list the same fields",
  );
});

test("the employee id is not printed in the CSV or the XLSX", () => {
  const { headers } = employeeListCsvContent(EMPLOYEES, "full");
  assert.ok(!headers.includes("Employee ID"), "the CSV must not have an id column");

  const xlsxHeaders = FULL_DETAILS_COLUMNS.map((column) => column.label);
  assert.ok(!xlsxHeaders.includes("EMPLOYEE ID"), "the XLSX must not have an id column");
});

test("an empty list exports nothing instead of failing", () => {
  const { headers, rows } = employeeListCsvContent([], "full");
  assert.equal(rows.length, 0);
  assert.ok(headers.length > 0);
});

test("the exports cover only the employees that were picked", async () => {
  // The picker selects the first employee only; the second is left out.
  const selected = EMPLOYEES.filter(
    (employee) => employee.employee_id === EMPLOYEE.employee_id,
  );

  // CSV — one row per picked employee.
  const { rows } = employeeListCsvContent(selected, "full");
  assert.equal(rows.length, 1);

  // PDF — the report holds the picked employees only.
  const blob = await exportEmployeeListPDF(selected, "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));
  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    text += await pageText(doc, index);
  }
  assert.ok(text.includes("Juan"), "the picked employee must be printed");
  assert.ok(!text.includes("Ana"), "an employee that was not picked must not be printed");

  // XLSX — the workbook holds the picked employees only.
  const workbook = XLSX.read(await buildFullDetailsXLSX(selected), { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  assert.equal(grid.length, 3, "the header, the section row and one data row");
  assert.ok(
    grid[2].some((cell) => String(cell).includes("Juan")),
    "the picked employee must be in the workbook",
  );
});

test("an empty export says so instead of writing a blank document", () => {
  // Both exports report through the toast channel; each call emits its own
  // toast (same key, so it replaces the previous one in the store).
  const seen = new Set();
  const unsubscribe = subscribeToasts((toasts) => {
    for (const toast of toasts) {
      if (/No employee data/.test(toast.message)) seen.add(toast.id);
    }
  });

  try {
    exportEmployeeListCSV([], "full");
    exportEmployeeListPDF([], "full", { save: false });
  } finally {
    unsubscribe();
  }

  assert.equal(seen.size, 2, "both exports must report the empty list");
});
