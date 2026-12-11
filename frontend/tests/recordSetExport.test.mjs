import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as XLSX from "xlsx";
import { PDFDocument } from "pdf-lib";

import {
  buildServiceRecordSetPDF,
  buildServiceRecordSetXLSX,
  buildLeaveRecordSetPDF,
  buildLeaveRecordSetXLSX,
  buildServiceRecordSetPreview,
} from "../src/utils/recordSetExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const template = (name) =>
  fs.readFileSync(path.join(here, "..", "public", "templates", name));

const SERVICE_PDF_TEMPLATE = template("SERVICE RECORD-template.pdf");
const SERVICE_XLSX_TEMPLATE = template("service-record-template.xlsx");
const LEAVE_PDF_TEMPLATE = template("Leave record template.pdf");
const LEAVE_XLSX_TEMPLATE = template("Leave record template.xlsx");

const EMPLOYEES = [
  {
    employee_id: "2024-0001",
    first_name: "Juan",
    last_name: "Dela Cruz",
    full_name: "Dela Cruz, Juan",
    date_of_birth: "1990-01-01",
    birthplace: "Manila",
  },
  {
    employee_id: "2024-0002",
    first_name: "Maria",
    last_name: "Santos",
    full_name: "Santos, Maria",
    date_of_birth: "1992-02-02",
    birthplace: "Cebu",
  },
];

const serviceRecord = (designation) => ({
  date_from: "2020-01-06",
  date_to: null,
  designation,
  status: "Permanent",
  salary: 30000,
  station: "Manila",
  leave_without_pay: "None",
  is_original_appointment: 1,
});

const RECORDS = {
  "2024-0001": [serviceRecord("Administrative Assistant")],
  "2024-0002": [serviceRecord("Administrative Officer")],
};

const pageCount = async (blob) =>
  (await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))).getPageCount();

test("the Service Record PDF loads the PDF template, not the workbook", async () => {
  const requested = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return new Response(SERVICE_PDF_TEMPLATE, { status: 200 });
  };

  try {
    const blob = await buildServiceRecordSetPDF(EMPLOYEES, RECORDS);
    assert.ok(blob, "the export produces a document without template bytes");
    assert.equal(await pageCount(blob), EMPLOYEES.length);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.ok(
    requested.some((url) => url.endsWith("SERVICE RECORD-template.pdf")),
    `the PDF template is requested (got ${requested.join(", ")})`,
  );
  assert.ok(
    !requested.some((url) => url.endsWith(".xlsx")),
    `the workbook template is never loaded as a PDF (got ${requested.join(", ")})`,
  );
});

test("a multi-employee Service Record PDF keeps one form per employee", async () => {
  const blob = await buildServiceRecordSetPDF(EMPLOYEES, RECORDS, {
    templateBytes: SERVICE_PDF_TEMPLATE,
  });

  assert.ok(blob, "the export produces a document");
  assert.equal(await pageCount(blob), EMPLOYEES.length);
});

test("a multi-employee Service Record workbook gets one named sheet each", async () => {
  const bytes = await buildServiceRecordSetXLSX(EMPLOYEES, RECORDS, {
    templateBytes: SERVICE_XLSX_TEMPLATE,
  });
  const workbook = XLSX.read(bytes, { type: "array" });

  assert.equal(workbook.SheetNames.length, EMPLOYEES.length);
  assert.equal(new Set(workbook.SheetNames).size, EMPLOYEES.length);
  workbook.SheetNames.forEach((name, index) => {
    assert.match(name, new RegExp(`^${index + 1}\\. `));
    assert.ok(name.length <= 31, "Excel's sheet-name limit is respected");
    assert.ok(name.includes(EMPLOYEES[index].last_name));
  });
});

test("a multi-employee Leave Record PDF keeps one form per employee", async () => {
  const blob = await buildLeaveRecordSetPDF(EMPLOYEES, {}, {
    templateBytes: LEAVE_PDF_TEMPLATE,
  });

  assert.ok(blob, "the export produces a document");
  assert.equal(await pageCount(blob), EMPLOYEES.length);
});

test("a multi-employee Leave Record workbook gets one named sheet each", async () => {
  const bytes = await buildLeaveRecordSetXLSX(EMPLOYEES, {}, {
    templateBytes: LEAVE_XLSX_TEMPLATE,
  });
  const workbook = XLSX.read(bytes, { type: "array" });

  assert.equal(workbook.SheetNames.length, EMPLOYEES.length);
  assert.equal(new Set(workbook.SheetNames).size, EMPLOYEES.length);
  workbook.SheetNames.forEach((name, index) => {
    assert.match(name, new RegExp(`^${index + 1}\\. `));
  });
});

test("one employee keeps the plain document name, without an ordinal", async () => {
  const bytes = await buildServiceRecordSetXLSX([EMPLOYEES[0]], RECORDS, {
    templateBytes: SERVICE_XLSX_TEMPLATE,
  });
  const workbook = XLSX.read(bytes, { type: "array" });

  assert.equal(workbook.SheetNames.length, 1);
  assert.doesNotMatch(workbook.SheetNames[0], /^1\. /);
});

test("the set reports each finished form to the preview", async () => {
  const progress = [];

  const blob = await buildServiceRecordSetPDF(EMPLOYEES, RECORDS, {
    templateBytes: SERVICE_PDF_TEMPLATE,
    onProgress: (done, total) => progress.push([done, total]),
  });

  assert.ok(blob);
  assert.deepEqual(progress, [
    [1, 2],
    [2, 2],
  ]);
});

test("a preview stops at its form limit and says what the download will hold", async () => {
  const preview = await buildServiceRecordSetPreview(EMPLOYEES, RECORDS, {
    templateBytes: SERVICE_PDF_TEMPLATE,
    limit: 1,
  });

  assert.ok(preview.blob, "the preview produces a document");
  assert.equal(await pageCount(preview.blob), 1);
  assert.equal(preview.shown, 1);
  assert.equal(preview.total, 2);
  assert.match(preview.note, /first 1 of 2 employee forms/);
  assert.match(preview.note, /Downloading will include all 2/);
});

test("a preview of the whole set carries no note", async () => {
  const preview = await buildServiceRecordSetPreview(EMPLOYEES, RECORDS, {
    templateBytes: SERVICE_PDF_TEMPLATE,
  });

  assert.equal(preview.note, "");
  assert.equal(preview.shown, 2);
  assert.equal(preview.total, 2);
});

test("an empty scope produces no document", async () => {
  assert.equal(await buildServiceRecordSetPDF([], {}), null);
  assert.equal(await buildServiceRecordSetXLSX([], {}), null);
  assert.equal(await buildLeaveRecordSetPDF([], {}), null);
  assert.equal(await buildLeaveRecordSetXLSX([], {}), null);
});
