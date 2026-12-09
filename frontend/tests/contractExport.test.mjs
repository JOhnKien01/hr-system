import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import JSZip from "jszip";
import * as XLSX from "xlsx";

import {
  buildContractDataXLSX,
  buildContractFullXLSX,
  buildXLSXTable,
  contractCsvContent,
  contractDataXlsxPreview,
  contractExportRecord,
  contractFileName,
  contractListFileName,
  contractXlsxPreview,
  contractXlsxRows,
  exportContractListPDF,
  exportContractProfilePDF,
} from "../src/utils/employeeExport.js";
import { formatTinDisplay } from "../src/utils/tin.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf")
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

// A contract of service record, exactly as the API returns it.
const CONTRACT = {
  employee_id: 88,
  first_name: "Maria",
  middle_name: "Santos",
  last_name: "Reyes",
  full_name: "Maria Santos Reyes",
  sex: "Female",
  date_of_birth: "1990-04-12",
  civil_status: "Married",
  citizenship: "Filipino",
  tin_id: "123456789",
  email: "maria.reyes@dotr.gov.ph",
  contact_number: "09171234567",
  employment_status_name: "Contract of Service",
  position: "Administrative Assistant II",
  engagement_date: "2026-01-06",
  separation_date: null,
  separation_cause: null,
};

// A second record: the exports must never carry its data.
const OTHER_CONTRACT = {
  ...CONTRACT,
  employee_id: 89,
  first_name: "Ana",
  last_name: "Cruz",
  position: "Messenger",
  employment_status_name: "Job Order",
};

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// Every page text of a PDF, decoded from its content streams.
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

test("the contract record is mapped onto the field names the export reads", () => {
  const mapped = contractExportRecord(CONTRACT);

  assert.equal(mapped.civil_status_code, "Married");
  assert.equal(mapped.citizenship_code, "Filipino");
  assert.equal(mapped.tin, "123456789");
  assert.equal(mapped.email_address, "maria.reyes@dotr.gov.ph");
  assert.equal(mapped.mobile_number, "09171234567");
  // The record's own fields are untouched.
  assert.equal(mapped.position, "Administrative Assistant II");
  assert.equal(mapped.engagement_date, "2026-01-06");
  assert.equal(contractExportRecord(null), null);
});

test("the contract export is drawn on the letterhead, with the logos", async () => {
  const blob = await exportContractProfilePDF(
    contractExportRecord(CONTRACT),
    { save: false, templateBytes: TEMPLATE_BYTES },
  );

  assert.ok(blob instanceof Blob, "export must be a Blob");
  assert.equal(blob.type, "application/pdf");
  assert.ok(blob.size > 0, "export must not be empty");

  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.ok(logoCount(doc, 0) >= 1, "the export must carry the letterhead logo");

  const text = await pageText(doc, 0);

  // The contract's own data is on the page.
  assert.ok(text.includes("Reyes"), "the employee name must be printed");
  assert.ok(text.includes("Administrative Assistant II"), "the position must be printed");
  assert.ok(text.includes("Contract of Service"), "the contract type must be printed");
  assert.ok(text.includes("01/06/2026"), "the date hired must be printed");

  // Both sections of the contract document.
  assert.ok(text.includes("PERSONAL INFORMATION"), "the personal section must be printed");
  assert.ok(text.includes("CONTRACT INFORMATION"), "the contract section must be printed");
});

test("the contract export carries no other record's data", async () => {
  const blob = await exportContractProfilePDF(
    contractExportRecord(CONTRACT),
    { save: false, templateBytes: TEMPLATE_BYTES },
  );
  const text = await pageText(await PDFDocument.load(await bytesOf(blob)), 0);

  assert.ok(!text.includes("Cruz"), "another record's name must not appear");
  assert.ok(!text.includes("Messenger"), "another record's position must not appear");
  assert.ok(!text.includes("Job Order"), "another record's contract type must not appear");
});

test("the contract CSV carries the document header and the record's own rows", async () => {
  const { headers, rows, letterhead } = await contractCsvContent(
    contractExportRecord(CONTRACT),
    { letterhead: [] },
  );

  assert.deepEqual(headers, ["Field", "Value"]);

  const valueOf = (label) => {
    const row = rows.find(([rowLabel]) => rowLabel === label);
    return row ? row[1] : undefined;
  };

  assert.equal(valueOf("Full Name"), "Maria Santos Reyes");
  assert.equal(valueOf("Sex"), "Female");
  assert.equal(valueOf("Date of Birth"), "1990-04-12");
  assert.equal(valueOf("Civil Status"), "Married");
  assert.equal(valueOf("Citizenship"), "Filipino");
  assert.equal(valueOf("Position"), "Administrative Assistant II");
  assert.equal(valueOf("Contract Type"), "Contract of Service");
  assert.equal(valueOf("Date Hired"), "2026-01-06");

  // The document is two sections.
  assert.deepEqual(rows[0], ["PERSONAL INFORMATION", ""]);
  assert.ok(rows.some(([label]) => label === "CONTRACT INFORMATION"));

  // No employee-profile fields a contract record does not have.
  for (const label of ["Plantilla Item No.", "Salary Grade", "Item No.", "Position Code"]) {
    assert.ok(!valueOf(label), `${label} does not belong in a contract export`);
  }

  // Identifiers stay Excel-safe text.
  assert.ok(String(valueOf("TIN")).startsWith('="'));

  // The letterhead comes from the shared document template.
  const withLetterhead = await contractCsvContent(contractExportRecord(CONTRACT), {
    letterhead: [["Republic of the Philippines"]],
  });
  assert.deepEqual(withLetterhead.letterhead, [["Republic of the Philippines"]]);
});

test("the contract XLSX preview shows the workbook's own cells", async () => {
  const preview = await contractXlsxPreview(contractExportRecord(CONTRACT), {
    templateBytes: CSV_TEMPLATE_BYTES,
  });

  assert.equal(preview.sheets.length, 1);
  assert.equal(preview.sheets[0].startRow, 10);

  const rows = preview.sheets[0].rows;
  assert.deepEqual(rows[0], ["PERSONAL INFORMATION", ""]);
  assert.ok(rows.some(([label]) => label === "CONTRACT INFORMATION"));

  const valueOf = (label) => {
    const row = rows.find(([rowLabel]) => rowLabel === label);
    return row ? row[1] : undefined;
  };
  assert.equal(valueOf("Position"), "Administrative Assistant II");
  assert.equal(valueOf("Contract Type"), "Contract of Service");
  assert.equal(valueOf("Date Hired"), "2026-01-06");

  // The letterhead travels with the workbook.
  assert.ok(preview.visual.headerText.includes("DEPARTMENT OF TRANSPORTATION"));
  assert.equal(preview.visual.logos.length, 4);
});

test("the contract export file is named after the employee", () => {
  assert.match(
    contractFileName(CONTRACT, "pdf"),
    /^Maria_Reyes_Contract_Information_\d{4}-\d{2}-\d{2}\.pdf$/,
  );
  assert.match(
    contractFileName(CONTRACT, "csv"),
    /^Maria_Reyes_Contract_Information_\d{4}-\d{2}-\d{2}\.csv$/,
  );
  assert.match(
    contractFileName(CONTRACT, "xlsx"),
    /^Maria_Reyes_Contract_Information_\d{4}-\d{2}-\d{2}\.xlsx$/,
  );
});

test("the contract list PDF prints every contract, one per page", async () => {
  const blob = await exportContractListPDF([CONTRACT, OTHER_CONTRACT], {
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });

  assert.ok(blob instanceof Blob);

  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.ok(doc.getPageCount() >= 2, "each contract must start on its own page");

  const firstPage = await pageText(doc, 0);
  const secondPage = await pageText(doc, 1);

  assert.ok(firstPage.includes("PERSONAL INFORMATION"));
  assert.ok(firstPage.includes("CONTRACT INFORMATION"));
  assert.ok(firstPage.includes("Reyes"), "the first contract must be printed");
  assert.ok(firstPage.includes("Administrative Assistant II"));
  assert.ok(
    !firstPage.includes("Messenger"),
    "another contract must not run onto this page",
  );

  assert.ok(secondPage.includes("Cruz"), "the second contract must be printed");
  assert.ok(secondPage.includes("Messenger"));
  assert.ok(secondPage.includes("Job Order"), "its contract type must be printed");
});

// A second contract whose own name fields differ from its pre-composed name.
const SECOND_CONTRACT = { ...OTHER_CONTRACT, full_name: "Ana Cruz" };

// The letterhead workbook's document rows: every cell from the table's first
// row down, read by address so the letterhead above it is left out.
const LETTERHEAD_COLUMNS = ["D", "E", "F", "G", "H", "I", "J", "K", "L"];
const TABLE_START_ROW = 10; // the letterhead template's own table start

const sheetGrid = (bytes) => {
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  // !ref is 0-based; the rows below are read by their sheet row number.
  const lastRow = XLSX.utils.decode_range(sheet["!ref"]).e.r + 1;
  const rows = [];

  for (let row = TABLE_START_ROW; row <= lastRow; row++) {
    rows.push(
      LETTERHEAD_COLUMNS.map((column) => sheet[`${column}${row}`]?.v ?? ""),
    );
  }

  return rows;
};

test("the Contract Data Only workbook is the PDF's table on the letterhead", async () => {
  const bytes = await buildContractDataXLSX(
    [CONTRACT, SECOND_CONTRACT],
    { templateBytes: CSV_TEMPLATE_BYTES },
  );
  const rows = sheetGrid(bytes);

  assert.equal(
    rows[0][0],
    "Contract of Service / Job Order",
    "the table carries the title the PDF prints",
  );
  assert.deepEqual(rows[1].slice(0, 6), [
    "NO.",
    "FULL NAME",
    "SEX",
    "CIVIL STATUS",
    "DATE HIRED",
    "EMPLOYMENT STATUS",
  ]);

  assert.deepEqual(rows[2].slice(0, 6), [
    "1",
    "Maria Santos Reyes",
    "Female",
    "Married",
    "January 6, 2026",
    "Contract of Service",
  ]);
  assert.deepEqual(rows[3].slice(0, 6), [
    "2",
    "Ana Cruz",
    "Female",
    "Married",
    "January 6, 2026",
    "Job Order",
  ]);
});

test("the Full Contract Data workbook is the PDF's document on the letterhead", async () => {
  const bytes = await buildContractFullXLSX(
    [CONTRACT, SECOND_CONTRACT],
    { templateBytes: CSV_TEMPLATE_BYTES },
  );
  const rows = sheetGrid(bytes);

  // The first contract opens with the numbered heading the PDF gives it,
  // then its two sections as label/value pairs — the label in D, its value
  // in the value column G (the fourth cell of every row).
  const valueOf = (label) => rows.find((row) => row[0] === label)?.[3];

  assert.equal(rows[0][0], "1. Maria Santos Reyes");
  assert.equal(rows[1][0], "PERSONAL INFORMATION");
  assert.ok(rows.some((row) => row[0] === "CONTRACT INFORMATION"));

  assert.equal(valueOf("Full Name"), "Maria Santos Reyes");
  assert.equal(valueOf("Sex"), "Female");
  assert.equal(valueOf("Date of Birth"), "1990-04-12");
  assert.equal(valueOf("Civil Status"), "Married");
  assert.equal(valueOf("TIN"), formatTinDisplay("123456789"));
  assert.equal(valueOf("Position"), "Administrative Assistant II");
  assert.equal(valueOf("Contract Type"), "Contract of Service");
  assert.equal(valueOf("Date Hired"), "2026-01-06");

  // The next contract follows under its own heading, and its data never
  // runs into the record before it.
  const heading = rows.findIndex((row) => String(row[0]).startsWith("2. "));
  assert.ok(heading > 0, "the second contract must have its own heading");
  assert.ok(
    !rows.slice(0, heading).some((row) => row.includes("Messenger")),
    "another contract's position must not appear above its heading",
  );
  assert.ok(
    rows.slice(heading).some((row) => row.includes("Messenger")),
    "the second contract's own position must be printed",
  );
  assert.ok(
    !rows.slice(0, heading).some((row) => row.includes("Job Order")),
    "another contract's type must not appear above its heading",
  );
});

test("the contract workbooks are built on the letterhead template", async () => {
  const bytes = await buildContractDataXLSX([CONTRACT], {
    templateBytes: CSV_TEMPLATE_BYTES,
  });
  const zip = await JSZip.loadAsync(bytes);

  assert.ok(
    zip.file("xl/drawings/drawing1.xml"),
    "the letterhead logos must travel with the workbook",
  );

  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  assert.ok(xml.includes("<mergeCell "), "the letterhead's merges must survive");
});

test("the contract list XLSX preview shows the workbook's own cells", async () => {
  const preview = await contractDataXlsxPreview([CONTRACT], {
    templateBytes: CSV_TEMPLATE_BYTES,
  });

  assert.equal(preview.sheets.length, 1);
  assert.equal(
    preview.sheets[0].startRow,
    10,
    "the table starts below the letterhead",
  );
  assert.deepEqual(preview.sheets[0].rows[1].slice(0, 6), [
    "NO.",
    "FULL NAME",
    "SEX",
    "CIVIL STATUS",
    "DATE HIRED",
    "EMPLOYMENT STATUS",
  ]);
  assert.equal(preview.sheets[0].rows[2][1], "Maria Santos Reyes");
});

// Both records of the list carry distinct values, so a mixed-up record shows.
test("the contract list export is named after the report and the date", () => {
  assert.match(
    contractListFileName("pdf"),
    /^contract-of-service-full-details-\d{4}-\d{2}-\d{2}\.pdf$/,
  );
});

test("the built workbook's merge count matches its merge cells", async () => {
  const bytes = await buildXLSXTable(
    CSV_TEMPLATE_BYTES,
    contractXlsxRows(contractExportRecord(CONTRACT)),
  );
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  const declared = Number(/<mergeCells count="(\d+)"/.exec(xml)[1]);
  const actual = (xml.match(/<mergeCell /g) || []).length;

  assert.equal(declared, actual, "a wrong merge count makes Excel repair the file");
});
