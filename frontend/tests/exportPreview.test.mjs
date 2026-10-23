import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import * as XLSX from "xlsx";

import { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";

import {
  PROFILE_EXPORT_OPTIONS,
  buildPersonalXLSX,
  csvFileRows,
  loadCsvLetterhead,
  personalCsvContent,
  personalXlsxPreview,
  serviceRecordCsvContent,
  suspensionCsvContent,
  exportEmployeePersonalPDF,
  exportEmployeeServiceRecordsPDF,
  exportEmployeeSuspensionRecordsPDF,
} from "../src/utils/employeeExport.js";
import { buildServiceRecordXLSXPreview } from "../src/utils/exportServiceRecordXLSX.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf")
);
const SERVICE_RECORD_FORM_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "SERVICE RECORD-template.pdf")
);
const SERVICE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "service-record-template.xlsx")
);
const CSV_TEMPLATE_BYTES = fs.readFileSync(
  path.join(
    here,
    "..",
    "public",
    "templates",
    "Export-template-with-header.csv.xlsx"
  )
);

const EMPLOYEE = {
  employee_id: "2024-0001",
  full_name: "Juan Dela Cruz",
  first_name: "Juan",
  last_name: "Dela Cruz",
  position_title: "Administrative Assistant",
  employment_status_name: "Permanent",
  salary_grade: "12",
  tin: "123456789",
};

const SERVICE_RECORDS = [
  {
    date_from: "2020-01-06",
    date_to: null,
    designation: "Administrative Assistant",
    status: "Permanent",
    salary: 30000,
    station: "Manila",
    leave_without_pay: "None",
    is_original_appointment: 1,
    separation_cause: "",
  },
];

const SUSPENSIONS = [
  {
    start_date: "2023-05-01",
    end_date: "2023-05-15",
    remarks: "Under investigation",
    status: "Cleared",
  },
];

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// Every page text of a PDF, decoded from its content streams. pdf-lib
// writes text as hex strings, so those are turned back into characters.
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

// The letterhead's logos — the images the template carries.
function logoCount(doc, index) {
  const page = doc.getPage(index);
  const xObjects = page.node.Resources()?.lookup(PDFName.of("XObject"));

  if (!xObjects) return 0;

  let count = 0;
  for (const [, ref] of xObjects.entries()) {
    const stream = doc.context.lookup(ref);
    if (stream?.dict?.get(PDFName.of("Subtype"))?.toString() === "/Image") count++;
  }
  return count;
}

async function assertPdfBlob(blob) {
  assert.ok(blob instanceof Blob, "export must be a Blob");
  assert.equal(blob.type, "application/pdf");
  assert.ok(blob.size > 0, "export must not be empty");

  const head = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
  assert.equal(head, "%PDF-");
}

test("every profile tab offers the formats it actually exports", () => {
  assert.deepEqual(Object.keys(PROFILE_EXPORT_OPTIONS).sort(), [
    "history",
    "personal",
    "suspension",
  ]);

  for (const [tab, options] of Object.entries(PROFILE_EXPORT_OPTIONS)) {
    assert.ok(options.label, `${tab} needs a button label`);
    assert.ok(options.formats.length > 0, `${tab} needs at least one format`);
    assert.ok(
      options.formats.every((format) => ["pdf", "csv", "xlsx"].includes(format)),
      `${tab} has an unknown format`
    );
    // PDF is always available — it is what the preview renders.
    assert.ok(options.formats.includes("pdf"), `${tab} must offer PDF`);
    // No duplicates.
    assert.equal(new Set(options.formats).size, options.formats.length);
  }

  // Suspensions have no XLSX export, so the modal must not offer one.
  assert.ok(!PROFILE_EXPORT_OPTIONS.suspension.formats.includes("xlsx"));
  assert.ok(PROFILE_EXPORT_OPTIONS.personal.formats.includes("xlsx"));
  assert.ok(PROFILE_EXPORT_OPTIONS.history.formats.includes("xlsx"));
});

test("the personal export is drawn on the letterhead, with the logos", async () => {
  const blob = await exportEmployeePersonalPDF(EMPLOYEE, {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });

  await assertPdfBlob(blob);

  const doc = await PDFDocument.load(await bytesOf(blob));

  // The letterhead's logos travel with the page.
  assert.ok(logoCount(doc, 0) >= 1, "the export must carry the letterhead logo");

  // The data is on the page, and the old title block is gone.
  const text = await pageText(doc, 0);
  assert.ok(text.includes("Dela Cruz"), "the employee name must be printed");
  assert.ok(!text.includes("2024-0001"), "the employee id must not be printed");
  assert.ok(!text.includes("Employee ID"), "the employee id label must not be printed");
  assert.ok(!text.includes("Report Generated"), "the title block must be gone");
  assert.ok(!text.includes("Generated By"), "the title block must be gone");
});

test("the service record and suspension exports build on the letterhead", async () => {
  const service = await exportEmployeeServiceRecordsPDF(
    EMPLOYEE,
    SERVICE_RECORDS,
    { save: false, templateBytes: SERVICE_RECORD_FORM_TEMPLATE_BYTES }
  );
  await assertPdfBlob(service);

  const serviceDoc = await PDFDocument.load(await bytesOf(service));
  assert.ok(logoCount(serviceDoc, 0) >= 1);
  const serviceText = await pageText(serviceDoc, 0);
  assert.ok(
    serviceText.includes("Assistant"),
    "the service record must be printed"
  );
  assert.ok(serviceText.includes("Date/Cause"), "the service table header must be printed");

  const suspension = await exportEmployeeSuspensionRecordsPDF(
    EMPLOYEE,
    SUSPENSIONS,
    { save: false, templateBytes: TEMPLATE_BYTES }
  );
  await assertPdfBlob(suspension);

  const suspensionDoc = await PDFDocument.load(await bytesOf(suspension));
  assert.ok(logoCount(suspensionDoc, 0) >= 1);
  assert.ok(
    (await pageText(suspensionDoc, 0)).includes("Under investigation"),
    "the suspension must be printed"
  );
});

test("a long service record paginates with the official form on every page", async () => {
  const many = Array.from({ length: 40 }, (_, index) => ({
    ...SERVICE_RECORDS[0],
    date_from: `20${10 + (index % 10)}-01-06`,
    designation: `Administrative Assistant ${index + 1}`,
  }));

  const blob = await exportEmployeeServiceRecordsPDF(EMPLOYEE, many, {
    save: false,
    templateBytes: SERVICE_RECORD_FORM_TEMPLATE_BYTES,
  });

  const doc = await PDFDocument.load(await bytesOf(blob));

  assert.ok(doc.getPageCount() > 1, "the report must spill onto a second page");

  for (let index = 0; index < doc.getPageCount(); index++) {
    // The letterhead travels with every page.
    assert.ok(logoCount(doc, index) >= 1, `page ${index + 1} lost its logo`);

    const text = await pageText(doc, index);
    assert.ok(text.includes("Assistant"), `page ${index + 1} lost its records`);
    assert.ok(text.includes("Date/Cause"), `page ${index + 1} lost its table header`);
  }
});

test("the CSV document template is read as the file's header block", async () => {
  const letterhead = await loadCsvLetterhead(CSV_TEMPLATE_BYTES);

  // The template keeps the letterhead in one merged cell — its lines
  // become the CSV's header rows.
  assert.deepEqual(letterhead, [
    ["Republic of the Philippines"],
    ["DEPARTMENT OF TRANSPORTATION"],
    ["Cordillera Administrative Region"],
    ["2601 Benguet"],
    ["e-mail: car@dotr.gov.ph"],
  ]);
});

test("the CSV preview carries the exported CSV's own headers and rows", async () => {
  const { headers, rows } = await serviceRecordCsvContent(SERVICE_RECORDS, {
    letterhead: [],
  });

  // The headers are the exported file's headers, in order.
  assert.deepEqual(headers, [
    "Services - From",
    "Services - To",
    "Record of Appointment - Designation",
    "Record of Appointment - Status",
    "Record of Appointment - Salary",
    "Office Entity/Division - Station / Place of Assignment",
    "L/V Abs - W/O Pay",
    "Separation - Date/Cause",
  ]);

  assert.equal(rows.length, SERVICE_RECORDS.length);
  // Same value handling as the export: raw dates, an open record reads
  // "Present", the original appointment marker, no formatting.
  assert.deepEqual(rows[0], [
    "2020-01-06",
    "Present",
    "Administrative Assistant",
    "Permanent",
    30000,
    "Manila",
    "None",
    "Original Appointment",
  ]);
});

test("the CSV file starts with the template's header, then the table", async () => {
  const letterhead = await loadCsvLetterhead(CSV_TEMPLATE_BYTES);
  const content = await serviceRecordCsvContent(SERVICE_RECORDS, { letterhead });

  const fileRows = csvFileRows(content);

  // The document header comes first, then the table's header row, then
  // the records — exactly what the file holds.
  assert.deepEqual(fileRows[0], ["Republic of the Philippines"]);
  assert.deepEqual(fileRows[letterhead.length], content.headers);
  assert.deepEqual(fileRows[letterhead.length + 1], content.rows[0]);
  assert.equal(fileRows.length, letterhead.length + 1 + content.rows.length);
});

test("the personal and suspension CSV previews carry their own rows", async () => {
  const personal = await personalCsvContent(EMPLOYEE, { letterhead: [] });
  assert.deepEqual(personal.headers, ["Field", "Value"]);
  assert.ok(personal.rows.some(([label]) => label === "Full Name"));
  assert.ok(!personal.rows.some(([label]) => label === "Employee ID"));
  assert.ok(!personal.rows.some(([, value]) => value === EMPLOYEE.employee_id));
  // Identifiers stay Excel-safe text in the file and in the preview.
  assert.ok(personal.rows.some(([, value]) => String(value).startsWith('="')));

  const suspension = await suspensionCsvContent(SUSPENSIONS, { letterhead: [] });
  assert.deepEqual(suspension.headers, ["No.", "Start Date", "End Date", "Remarks", "Status"]);
  assert.deepEqual(suspension.rows[0], [
    1,
    "2023-05-01",
    "2023-05-15",
    "Under investigation",
    "Cleared",
  ]);
});

test("the XLSX preview shows the workbook's own cells, not the CSV ones", async () => {
  const preview = await buildServiceRecordXLSXPreview(EMPLOYEE, SERVICE_RECORDS, {
    templateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
  });

  assert.equal(preview.sheets.length, 1);

  const sheet = preview.sheets[0];
  assert.ok(sheet.name, "the worksheet must be named");
  // The record table starts at the template's header row.
  assert.equal(sheet.startRow, 21);
  assert.equal(sheet.rows.length, SERVICE_RECORDS.length + 1);

  // The column captions come from the template.
  assert.deepEqual(sheet.rows[0], [
    "From",
    "To",
    "Designation",
    "Status",
    "Salary",
    "Station/ Place of Assignment",
    "W/O PAY",
    "Date/Cause",
  ]);

  // The record row is the workbook's own text: a formatted date, a peso
  // salary and "Present" for the open record — unlike the CSV, which
  // keeps the raw values.
  assert.deepEqual(sheet.rows[1], [
    "January 6, 2020",
    "Present",
    "Administrative Assistant",
    "Permanent",
    "₱30,000.00",
    "Manila",
    "None",
    "Original Appointment",
  ]);
});

test("the personal XLSX preview renders the supplied template letterhead", async () => {
  const preview = await personalXlsxPreview(EMPLOYEE, {
    templateBytes: CSV_TEMPLATE_BYTES,
  });

  assert.equal(preview.sheets.length, 1);
  assert.equal(preview.sheets[0].name, "Export-template-with-header");
  assert.equal(preview.sheets[0].startRow, 10);
  assert.deepEqual(preview.sheets[0].rows[0], ["PERSONAL INFORMATION", ""]);
  assert.deepEqual(preview.sheets[0].rows[1], ["Full Name", "Dela Cruz Juan"]);
  assert.ok(!preview.sheets[0].rows.some(([label]) => label === "Employee ID"));
  assert.ok(!preview.sheets[0].rows.some(([, value]) => value === EMPLOYEE.employee_id));
  assert.ok(
    preview.sheets[0].rows.some(([label]) => label === "Full Name"),
    "the preview must carry the employee fields"
  );
  assert.ok(
    preview.visual.headerText.includes("DEPARTMENT OF TRANSPORTATION"),
    "the visual preview must carry the template's letterhead"
  );
  assert.equal(preview.visual.logos.length, 4);
  assert.ok(
    preview.visual.logos.every((logo) => logo.src.startsWith("data:image/png;base64,")),
    "the visual preview must include the template's embedded logos"
  );
  assert.deepEqual(
    preview.visual.logos.map(({ column, row, endColumn, endRow }) => [
      column,
      row,
      endColumn,
      endRow,
    ]),
    [
      [1, 2, 3, 5],
      [3, 2, 4, 5],
      [10, 2, 11, 5],
      [11, 2, 12, 5],
    ],
    "logos must keep their worksheet positions and sizes"
  );
  assert.deepEqual(preview.visual.layout, {
    columnCount: 13,
    letterheadRows: 8,
    tableStartColumn: 3,
    tableColumnCount: 9,
    tableStartRow: 10,
  });
});

test("the personal XLSX download preserves template assets and writes employee cells", async () => {
  const bytes = await buildPersonalXLSX(CSV_TEMPLATE_BYTES, EMPLOYEE);
  const zip = await JSZip.loadAsync(bytes);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const worksheetXml = await zip.file("xl/worksheets/sheet1.xml").async("string");

  assert.equal(workbook.SheetNames[0], "Export-template-with-header");
  assert.equal(sheet.D10.v, "PERSONAL INFORMATION");
  assert.equal(sheet.G10, undefined);
  assert.equal(sheet.D11.v, "Full Name");
  assert.equal(sheet.G11.v, "Dela Cruz Juan");
  assert.ok(
    !Object.values(sheet).some((cell) => cell?.v === EMPLOYEE.employee_id),
    "the workbook must omit the employee ID value"
  );
  assert.match(worksheetXml, /<mergeCell ref="D2:L7"\/>/);
  assert.match(worksheetXml, /<mergeCell ref="D10:L10"\/>/);
  assert.match(worksheetXml, /<mergeCell ref="D11:F11"\/>/);
  assert.ok(zip.file("xl/drawings/drawing1.xml"));
  assert.equal(
    Object.keys(zip.files).filter((name) => /^xl\/media\/image\d+\.png$/.test(name)).length,
    4
  );
});

test("the personal XLSX table has agency-blue labels and bordered cells", async () => {
  const bytes = await buildPersonalXLSX(CSV_TEMPLATE_BYTES, EMPLOYEE);
  const zip = await JSZip.loadAsync(bytes);
  const worksheetXml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  const stylesXml = await zip.file("xl/styles.xml").async("string");
  const cellXfsXml = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1];
  const fontsXml = /<fonts\b[^>]*>([\s\S]*?)<\/fonts>/.exec(stylesXml)?.[1];
  const bordersXml = /<borders\b[^>]*>([\s\S]*?)<\/borders>/.exec(stylesXml)?.[1];
  assert.ok(cellXfsXml, "template must include cell styles");

  const xfs = [...cellXfsXml.matchAll(/<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g)]
    .map(([, attributes]) => attributes);
  const fonts = [...fontsXml.matchAll(/<font\b[^>]*>([\s\S]*?)<\/font>/g)]
    .map(([, font]) => font);
  const borders = [...bordersXml.matchAll(/<border\b[^>]*>([\s\S]*?)<\/border>/g)]
    .map(([, border]) => border);
  const styleFor = (ref) => {
    const styleId = Number(new RegExp(`<c r="${ref}" s="(\\d+)"`).exec(worksheetXml)?.[1]);
    assert.ok(Number.isInteger(styleId), `${ref} must reference a cell style`);
    return xfs[styleId];
  };
  const attribute = (style, name) =>
    new RegExp(`\\b${name}="(\\d+)"`).exec(style)?.[1];

  const headerStyle = styleFor("D10");
  const labelStyle = styleFor("D11");
  const valueStyle = styleFor("G11");

  assert.notEqual(headerStyle, labelStyle);
  assert.notEqual(labelStyle, valueStyle);
  assert.ok(Number(attribute(headerStyle, "fillId")) > 0);
  assert.equal(attribute(labelStyle, "fillId"), "0");
  assert.ok(Number(attribute(valueStyle, "borderId")) > 0);
  assert.match(stylesXml, /rgb="FF1A3C6E"/, "header matches PDF section blue");
  assert.match(fonts[Number(attribute(labelStyle, "fontId"))], /rgb="FF1A3C6E"/);
  const labelBorder = borders[Number(attribute(labelStyle, "borderId"))];
  assert.match(labelBorder, /<bottom style="thin"/);
  assert.doesNotMatch(labelBorder, /<(left|right) style=/);
  assert.ok(
    ["D10", "E10", "F10", "G10", "H10", "L10", "D11", "E11", "F11", "G11", "H11", "L11"]
      .every((ref) => Number(attribute(styleFor(ref), "borderId")) > 0),
    "merged header, label and value cells all have table borders"
  );
});
