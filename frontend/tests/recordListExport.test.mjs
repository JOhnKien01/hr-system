import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import {
  ARCHIVED_CONTRACT_COLUMNS,
  ARCHIVED_EMPLOYEE_COLUMNS,
  CONTRACT_LIST_COLUMNS,
  TRASHED_EMPLOYEE_COLUMNS,
  buildRecordListRows,
  exportRecordListPDF,
  exportRecordListsPDF,
  recordListFileName,
} from "../src/utils/recordListExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf"),
);

const CONTRACT = {
  employee_id: 88,
  full_name: "Maria Santos Reyes",
  sex: "Female",
  civil_status: "Married",
  engagement_date: "2026-01-06",
  separation_date: null,
  employment_status_name: "Contract of Service",
  archived_at: "2026-10-22T01:12:30.000Z",
  trashed_at: "2026-10-23T01:12:30.000Z",
};

const ARCHIVED_EMPLOYEE = {
  employee_id: 91,
  full_name: "Juan Santos Dela Cruz",
  plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017",
  position_title: "Administrative Assistant",
  operating_unit_name: "Cordillera Administrative Region",
  place_name: "Baguio City",
  archived_at: "2026-10-22T01:12:30.000Z",
};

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

test("the contract list PDF prints the records in view on the letterhead", async () => {
  const blob = await exportRecordListPDF(
    CONTRACT_LIST_COLUMNS,
    [CONTRACT, { ...CONTRACT, employee_id: 89, full_name: "Ana Cruz", civil_status: "Single" }],
    { title: "Contract of Service / Job Order", save: false, templateBytes: TEMPLATE_BYTES },
  );

  assert.ok(blob instanceof Blob, "export must be a Blob");
  assert.equal(blob.type, "application/pdf");

  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);

  assert.ok(text.includes("CONTRACT OF SERVICE / JOB ORDER"), "the report must be titled");
  assert.ok(text.includes("Full Name"), "the column headers must be printed");
  assert.ok(text.includes("Maria Santos Reyes"), "the first record must be printed");
  assert.ok(text.includes("Ana Cruz"), "the second record must be printed");
  assert.ok(text.includes("January 6, 2026"), "the date hired must be formatted for print");
});

test("the archive and trash lists print their own date column", async () => {
  const archived = await exportRecordListPDF(
    ARCHIVED_EMPLOYEE_COLUMNS,
    [ARCHIVED_EMPLOYEE],
    { title: "Archived Employees", save: false, templateBytes: TEMPLATE_BYTES },
  );
  const archivedDoc = await PDFDocument.load(await bytesOf(archived));
  const archivedText = await pageText(archivedDoc, 0);

  assert.ok(archivedText.includes("ARCHIVED EMPLOYEES"));
  assert.ok(archivedText.includes("Date Archived"), "the archive date column must be headed");
  assert.ok(
    archivedText.includes("October 22, 2026"),
    "the archived instant must be printed as the Philippine calendar day",
  );

  const trashed = await exportRecordListPDF(
    TRASHED_EMPLOYEE_COLUMNS,
    [{ ...ARCHIVED_EMPLOYEE, trashed_at: "2026-10-23T01:12:30.000Z" }],
    { title: "Trashed Employees", save: false, templateBytes: TEMPLATE_BYTES },
  );
  const trashedText = await pageText(await PDFDocument.load(await bytesOf(trashed)), 0);

  assert.ok(trashedText.includes("Date Trashed"), "the trashed date column must be headed");
  assert.ok(trashedText.includes("October 23, 2026"));
});

test("the archived contract columns carry the contract's own dates", () => {
  assert.deepEqual(
    ARCHIVED_CONTRACT_COLUMNS.map((column) => column.label),
    ["No.", "Full Name", "Contract Type", "Date Hired", "Date of Separation", "Date Archived"],
  );

  const [row] = buildRecordListRows(ARCHIVED_CONTRACT_COLUMNS, [CONTRACT]);

  assert.equal(row[0], "1");
  assert.equal(row[1], "Maria Santos Reyes");
  assert.equal(row[2], "Contract of Service");
  assert.equal(row[3], "January 6, 2026");
  assert.equal(row[4], "—", "a missing separation date prints as a dash");
  assert.equal(row[5], "October 22, 2026");
});

test("both archived lists print in one file, each on its own page", async () => {
  const blob = await exportRecordListsPDF(
    [
      {
        title: "Archived Employees",
        columns: ARCHIVED_EMPLOYEE_COLUMNS,
        records: [ARCHIVED_EMPLOYEE],
      },
      {
        title: "Archived Contract of Service / Job Order",
        columns: ARCHIVED_CONTRACT_COLUMNS,
        records: [CONTRACT],
        pageBreakBefore: true,
      },
    ],
    { title: "Archived Records", save: false, templateBytes: TEMPLATE_BYTES },
  );

  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.ok(doc.getPageCount() >= 2, "the contracts must start on a fresh page");

  const firstPage = await pageText(doc, 0);
  const secondPage = await pageText(doc, 1);

  assert.ok(firstPage.includes("ARCHIVED EMPLOYEES"));
  assert.ok(firstPage.includes("Juan Santos Dela Cruz"));
  assert.ok(
    !firstPage.includes("Maria Santos Reyes"),
    "the contracts must not run onto the employees' page",
  );

  assert.ok(secondPage.includes("ARCHIVED CONTRACT OF SERVICE / JOB ORDER"));
  assert.ok(secondPage.includes("Maria Santos Reyes"));
  assert.ok(secondPage.includes("Contract of Service"), "the contract type must be printed");
});

test("a single report stays one table with no blank leading page", async () => {
  const blob = await exportRecordListsPDF(
    [
      {
        title: "Archived Employees",
        columns: ARCHIVED_EMPLOYEE_COLUMNS,
        records: [ARCHIVED_EMPLOYEE],
      },
    ],
    { save: false, templateBytes: TEMPLATE_BYTES },
  );
  const doc = await PDFDocument.load(await bytesOf(blob));

  assert.equal(doc.getPageCount(), 1);
  assert.ok((await pageText(doc, 0)).includes("Juan Santos Dela Cruz"));
});

test("an empty list still writes a readable document", async () => {
  const blob = await exportRecordListPDF([], [], {
    title: "Archived Contracts",
    save: false,
    templateBytes: TEMPLATE_BYTES,
  });
  const text = await pageText(await PDFDocument.load(await bytesOf(blob)), 0);

  assert.ok(text.includes("ARCHIVED CONTRACTS"));
  assert.ok(text.includes("No records to display."));
});

test("the export file is named after the report and the date", () => {
  assert.match(
    recordListFileName("contract-of-service"),
    /^contract-of-service-\d{4}-\d{2}-\d{2}\.pdf$/,
  );
});
