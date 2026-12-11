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
  exportEmployeeListPDF,
  exportEmployeeProfileAllDataPDF,
} from "../src/utils/employeeExport.js";
import { subscribeToasts } from "../src/utils/toast.js";
import { buildFullEmployeeDataXLSX } from "../src/utils/exportProfileXLSX.js";
import { buildEmployeeDataOnlyXLSX } from "../src/utils/exportEmployeeDataOnlyXLSX.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf")
);
const DATA_ONLY_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "employee_data_only_template_xlsx.xlsx")
);
const SERVICE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "SERVICE RECORD-template.pdf")
);
const XLSX_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template-with-header.csv.xlsx")
);
const SERVICE_RECORD_XLSX_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "service-record-template.xlsx")
);
const LEAVE_RECORD_XLSX_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.xlsx")
);
const LEAVE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.pdf")
);

// Node cannot fetch, so the workbook builders are handed the templates.
const XLSX_OPTIONS = {
  templateBytes: {
    personal: XLSX_TEMPLATE_BYTES,
    service: SERVICE_RECORD_XLSX_TEMPLATE_BYTES,
    leave: LEAVE_RECORD_XLSX_TEMPLATE_BYTES,
  },
};

// Each employee's own history, keyed by employee id — the shape the page
// fetches it in for the Full Employee Data export.
const SERVICE_RECORDS = {
  2843: [
    {
      date_from: "2015-01-06",
      date_to: "2020-05-31",
      designation: "Administrative Officer I",
      status: "Permanent",
      salary: "30000",
      station: "Baguio City Office",
    },
    {
      date_from: "2020-06-01",
      designation: "Administrative Officer II",
      status: "Permanent",
      salary: "35000",
      station: "Manila Central Office",
    },
  ],
  2844: [
    {
      date_from: "2019-03-01",
      designation: "Records Officer",
      status: "Job Order",
      salary: "20000",
      station: "Cebu Field Office",
    },
  ],
};

const SUSPENSIONS = {
  2843: [
    {
      start_date: "2023-05-01",
      end_date: "2023-05-15",
      remarks: "Under investigation",
      status: "Cleared",
    },
  ],
  2844: [],
};

const RELATED = {
  serviceRecords: SERVICE_RECORDS,
  suspensions: SUSPENSIONS,
  leaveRecords: {},
};

// One sheet of a workbook, as its own text — the documents print cells, not
// table columns, so their values are read back cell by cell.
const sheetText = (workbook, name) => {
  const sheet = workbook.Sheets[name];
  assert.ok(sheet, `the ${name} sheet must exist`);

  return XLSX.utils
    .sheet_to_json(sheet, { header: 1, blankrows: false, defval: "" })
    .map((row) => row.join(" "))
    .join("\n");
};

const workbookText = (workbook) =>
  workbook.SheetNames.map((name) => sheetText(workbook, name)).join("\n");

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

// Text runs with their PDF baseline, for vertical-alignment checks.
async function textPositions(doc, index = 0) {
  const page = doc.getPage(index);
  const resolved = doc.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];
  let raw = "";
  for (const ref of refs) {
    const stream = doc.context.lookup(ref);
    if (stream instanceof PDFRawStream) {
      raw += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
    }
  }

  const positions = [];
  for (const block of raw.match(/BT[\s\S]*?ET/g) ?? []) {
    const y = /1 0 0 1 [\d.]+ ([\d.]+) Tm/.exec(block)?.[1];
    const hex = /<([0-9A-Fa-f\s]+)>\s*Tj/.exec(block)?.[1];
    if (!y || !hex) continue;
    const clean = hex.replace(/\s+/g, "");
    let text = "";
    for (let i = 0; i < clean.length; i += 2) {
      text += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    }
    positions.push({ y: Number(y), text });
  }
  return positions;
}

// ── Employee Data Only ────────────────────────────────────────────────────

test("the Employee Data Only PDF is titled Plantilla Employee Data", async () => {
  const blob = await exportEmployeeListPDF(EMPLOYEES, "core", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));

  assert.equal(doc.getTitle(), "Plantilla Employee Data");
  assert.equal(doc.getSubject(), "Plantilla Employee Data");
});

test("Operating Unit, Sex and Status values print uppercase in the PDF", async () => {
  const employee = {
    ...EMPLOYEE,
    operating_unit_name: "regional office",
    sex: "male",
    employment_status_name: "permanent",
  };
  const blob = await exportEmployeeListPDF([employee], "core", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);

  assert.ok(text.includes("REGIONAL OFFICE"), "operating unit must be uppercase");
  assert.ok(text.includes("MALE"), "sex must be uppercase");
  assert.ok(text.includes("PERMANENT"), "status must be uppercase");
  assert.ok(!text.includes("regional office"), "raw lowercase value must not print");
});

test("Operating Unit, Sex and Status values are uppercase in the XLSX", async () => {
  const employee = {
    ...EMPLOYEE,
    operating_unit_name: "regional office",
    sex: "male",
    employment_status_name: "permanent",
  };
  const bytes = await buildEmployeeDataOnlyXLSX(DATA_ONLY_TEMPLATE_BYTES, [employee]);
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  const cellText = (ref) =>
    new RegExp(`<c r="${ref}"[^>]*>(?:<is><t[^>]*>([^<]*)</t></is>|<v>([^<]*)</v>)`).exec(xml)?.[1] ?? "";

  assert.equal(cellText("E2"), "REGIONAL OFFICE");
  assert.equal(cellText("G2"), "MALE");
  assert.equal(cellText("H2"), "PERMANENT");
});

test("single-line cells share the top baseline of wrapped cells", async () => {
  const employee = {
    ...EMPLOYEE,
    place_name: "Cordillera Administrative Region (DOTr - CAR)",
    sex: "Male",
    employment_status_name: "Permanent",
  };
  const blob = await exportEmployeeListPDF([employee], "core", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));
  const positions = await textPositions(doc);

  const wrappedFirstLine = positions.find((item) => item.text.includes("Cordillera"));
  const singleValue = positions.find((item) => item.text === "MALE");
  const statusValue = positions.find((item) => item.text === "PERMANENT");

  assert.ok(wrappedFirstLine && singleValue && statusValue, "all cells must print");
  assert.ok(
    Math.abs(wrappedFirstLine.y - singleValue.y) < 0.2 &&
      Math.abs(wrappedFirstLine.y - statusValue.y) < 0.2,
    `top-aligned cells should share a baseline, got ${wrappedFirstLine.y}/${singleValue.y}/${statusValue.y}`,
  );
});

test("the Employee Data Only PDF centers its table cell text", () => {
  const source = fs.readFileSync(
    path.join(here, "..", "src", "utils", "employeeExport.js"),
    "utf8",
  );
  assert.match(source, /centerCells:\s*true/);

  const renderer = fs.readFileSync(
    path.join(here, "..", "src", "utils", "exportTemplatePDF.js"),
    "utf8",
  );
  assert.match(renderer, /const cellX = \(index, text, textFont, size\)/);
  assert.match(renderer, /x: cellX\(index, line, boldFont, cellSize\)/);
  assert.match(renderer, /x: cellX\(index, line, font, cellSize\)/);
});

test("the Employee Data Only PDF puts the name before the plantilla item", async () => {
  const blob = await exportEmployeeListPDF(EMPLOYEES, "core", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);

  const no = text.indexOf("No.");
  const name = text.indexOf("EMPLOYEE NAME");
  // The compact roster wraps the long header across lines.
  const item = text.indexOf("PLANTILLA ITEM");
  const position = text.indexOf("POSITION TITLE");

  assert.ok(no >= 0 && name > no && item > name && position > item,
    `expected No. < Employee Name < Plantilla Item < Position Title, got ${no}/${name}/${item}/${position}`);
});

test("the Employee Data Only XLSX header and rows follow the same order", async () => {
  const bytes = await buildEmployeeDataOnlyXLSX(DATA_ONLY_TEMPLATE_BYTES, EMPLOYEES);
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  const cellText = (ref) =>
    new RegExp(`<c r="${ref}"[^>]*>(?:<is><t[^>]*>([^<]*)</t></is>|<v>([^<]*)</v>)`).exec(xml)?.[1] ?? "";

  assert.equal(cellText("A1"), "No.");
  assert.equal(cellText("B1"), "EMPLOYEE NAME");
  assert.equal(cellText("C1"), "PLANTILLA ITEM NUMBER");
  assert.equal(cellText("D1"), "POSITION TITLE");

  assert.ok(cellText("B2").includes("Dela Cruz"), "name is in column B");
  assert.ok(cellText("C2").includes("OSEC"), "plantilla item is in column C");
  assert.ok(cellText("D2").includes("Assistant"), "position is in column D");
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
  // The narrow roster column wraps long names: the first line keeps the head
  // of the name, so match the head of the printed name.
  assert.ok(text.includes("Juan Santos Dela"), "the employee name must be printed");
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

test("the Full Employee Data PDF reports each profile it finishes", async () => {
  const suspensions = Object.fromEntries(
    EMPLOYEES.map((employee) => [employee.employee_id, employee.suspension ?? []]),
  );
  const progress = [];

  await exportEmployeeListPDF(EMPLOYEES, "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
    serviceTemplateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
    leaveTemplateBytes: LEAVE_RECORD_TEMPLATE_BYTES,
    suspensions,
    onProgress: (done, total) => progress.push([done, total]),
  });

  assert.deepEqual(
    progress.map(([done]) => done),
    EMPLOYEES.map((_, index) => index + 1),
    "one callback per finished employee, in order",
  );
  assert.ok(
    progress.every(([, total]) => total === EMPLOYEES.length),
    "every callback knows the selected total",
  );
});

test("the Full Employee Data PDF is the profile's documents per employee", async () => {
  const suspensions = Object.fromEntries(
    EMPLOYEES.map((employee) => [employee.employee_id, employee.suspension ?? []]),
  );
  const blob = await exportEmployeeListPDF(EMPLOYEES, "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
    serviceTemplateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
    leaveTemplateBytes: LEAVE_RECORD_TEMPLATE_BYTES,
    suspensions,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));

  assert.equal(doc.getTitle(), "Plantilla Employee Data");
  assert.equal(doc.getSubject(), "Plantilla Employee Data");

  // Every employee gets their own Personal, Service Record and Suspension
  // documents — never mixed with the next employee's.
  assert.ok(doc.getPageCount() >= EMPLOYEES.length * 3);

  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    text += await pageText(doc, index);
  }

  assert.ok(text.includes("PERSONAL INFORMATION"), "the personal document must be printed");
  assert.ok(text.includes("Issued in compliance"), "the Service Record form must be printed");
  assert.ok(text.includes("SUSPENSION HISTORY"), "the suspension document must be printed");
  assert.ok(text.includes("Dela Cruz"), "the employee name must be printed");
  assert.ok(text.includes("Administrative Assistant"), "the position must be printed");
  assert.ok(text.includes("Under investigation"), "the suspension must be printed");
});

test("the Full Employee Data XLSX is the profile's documents per employee", async () => {
  const bytes = await buildFullEmployeeDataXLSX(EMPLOYEES, RELATED, XLSX_OPTIONS);
  const workbook = XLSX.read(bytes, { type: "array" });

  assert.deepEqual(
    workbook.SheetNames,
    [
      "1. Personal Information",
      "1. Service Record",
      "1. Leave Records",
      "1. Suspension Records",
      "2. Personal Information",
      "2. Service Record",
      "2. Leave Records",
      "2. Suspension Records",
    ],
    "every employee gets the profile's four documents, in the order they print",
  );
});

test("each employee's sheets carry only their own documents", async () => {
  const bytes = await buildFullEmployeeDataXLSX(EMPLOYEES, RELATED, XLSX_OPTIONS);
  const workbook = XLSX.read(bytes, { type: "array" });

  // The Personal Information sheet is the personal document itself.
  assert.ok(
    sheetText(workbook, "1. Personal Information").includes("Administrative Assistant"),
    "the personal document must carry the employee's own fields",
  );
  assert.ok(
    sheetText(workbook, "2. Personal Information").includes("Ana"),
    "the next employee's own document must follow",
  );
  assert.ok(
    !sheetText(workbook, "2. Personal Information").includes("Juan"),
    "an employee's document must never carry another's name",
  );

  // The official Service Record form, filled with that employee's history.
  const firstService = sheetText(workbook, "1. Service Record");
  const secondService = sheetText(workbook, "2. Service Record");
  assert.ok(firstService.includes("Baguio City Office"), "the entries must reach the form");
  assert.ok(
    !firstService.includes("Cebu Field Office"),
    "another employee's entry must not appear on this form",
  );
  assert.ok(secondService.includes("Cebu Field Office"));
  assert.ok(!secondService.includes("Baguio City Office"));

  // The Suspension Records document, on the same letterhead.
  assert.ok(
    sheetText(workbook, "1. Suspension Records").includes("Under investigation"),
    "the suspension history must be exported",
  );
  assert.ok(
    sheetText(workbook, "2. Suspension Records").includes("No suspension records on file."),
    "an empty history still gets its document",
  );
});

test("the employee id is not printed in the XLSX", async () => {
  const bytes = await buildFullEmployeeDataXLSX([EMPLOYEE], RELATED, XLSX_OPTIONS);
  const text = workbookText(XLSX.read(bytes, { type: "array" }));

  assert.ok(
    !/employee id/i.test(text),
    "the XLSX must not print an employee id column",
  );
});

test("the exports cover only the employees that were picked", async () => {
  // The picker selects the first employee only; the second is left out.
  const selected = EMPLOYEES.filter(
    (employee) => employee.employee_id === EMPLOYEE.employee_id,
  );

  // PDF — the report holds the picked employees only.
  const blob = await exportEmployeeListPDF(selected, "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
    serviceTemplateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
    leaveTemplateBytes: LEAVE_RECORD_TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));
  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    text += await pageText(doc, index);
  }
  assert.ok(text.includes("Juan"), "the picked employee must be printed");
  assert.ok(!text.includes("Ana"), "an employee that was not picked must not be printed");

  // XLSX — the workbook holds the picked employees only.
  const bytes = await buildFullEmployeeDataXLSX(selected, RELATED, XLSX_OPTIONS);
  const workbook = XLSX.read(bytes, { type: "array" });

  assert.deepEqual(
    workbook.SheetNames,
    ["Personal Information", "Service Record", "Leave Records", "Suspension Records"],
    "one employee keeps the documents' own sheet names",
  );

  const xlsxText = workbookText(workbook);
  assert.ok(xlsxText.includes("Juan"), "the picked employee must be in the workbook");
  assert.ok(
    !xlsxText.includes("Ana"),
    "an employee that was not picked must not be in the workbook",
  );
});

// ── The Full Employee Data documents are the profile's own ────────────────

// The internal identifiers neither page may print — a document identifies the
// person by name, not by database keys.
const INTERNAL_FIELDS = [
  "Employee ID",
  "Employment Status ID",
  "Official Employment ID",
  "Employment ID",
  "Separation Date",
  "Separation Cause",
  "Position ID",
  "Position Code",
  "Position Level Code",
  "Level Code",
  "Area Code",
  "Operating Unit ID",
  "Operating Unit Code",
  "Place Assignment ID",
  "Assignment ID",
  "Area Type Code",
  "Type Code",
];

const PROFILE_OPTIONS = {
  save: false,
  templateBytes: {
    personal: TEMPLATE_BYTES,
    service: SERVICE_RECORD_TEMPLATE_BYTES,
    suspension: TEMPLATE_BYTES,
    leave: LEAVE_RECORD_TEMPLATE_BYTES,
  },
};

const pdfTextOf = async (blob) => {
  const doc = await PDFDocument.load(await bytesOf(blob));
  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    text += await pageText(doc, index);
  }
  return text;
};

test("the Full Employee Data documents are the profile's All Data documents", async () => {
  const related = {
    serviceRecords: SERVICE_RECORDS[EMPLOYEE.employee_id] ?? [],
    suspensions: SUSPENSIONS[EMPLOYEE.employee_id] ?? [],
  };

  const profile = await exportEmployeeProfileAllDataPDF(
    EMPLOYEE,
    related,
    PROFILE_OPTIONS,
  );

  const list = await exportEmployeeListPDF([EMPLOYEE], "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
    serviceTemplateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
    leaveTemplateBytes: LEAVE_RECORD_TEMPLATE_BYTES,
    serviceRecords: SERVICE_RECORDS,
    suspensions: SUSPENSIONS,
  });

  assert.equal(
    await pdfTextOf(list),
    await pdfTextOf(profile),
    "the list export must write the profile's own documents",
  );
});

test("the Full Employee Data documents print no internal system fields", async () => {
  const related = {
    serviceRecords: SERVICE_RECORDS,
    suspensions: SUSPENSIONS,
  };

  const pdfText = await pdfTextOf(
    await exportEmployeeListPDF(EMPLOYEES, "full", {
      save: false,
      templateBytes: TEMPLATE_BYTES,
      serviceTemplateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
      leaveTemplateBytes: LEAVE_RECORD_TEMPLATE_BYTES,
      ...related,
    }),
  );

  const xlsxText = workbookText(
    XLSX.read(await buildFullEmployeeDataXLSX(EMPLOYEES, related, XLSX_OPTIONS), {
      type: "array",
    }),
  );

  for (const label of INTERNAL_FIELDS) {
    assert.ok(!pdfText.includes(label), `${label} must not appear in the PDF`);
    assert.ok(!xlsxText.includes(label), `${label} must not appear in the XLSX`);
  }
});

test("an empty export says so instead of writing a blank document", () => {
  // An empty list reports through the toast channel — no file is written.
  const seen = new Set();
  const unsubscribe = subscribeToasts((toasts) => {
    for (const toast of toasts) {
      if (/No employee data/.test(toast.message)) seen.add(toast.id);
    }
  });

  try {
    exportEmployeeListPDF([], "full", { save: false });
    exportEmployeeListPDF([], "core", { save: false });
  } finally {
    unsubscribe();
  }

  assert.equal(seen.size, 2, "both exports must report the empty list");
});
