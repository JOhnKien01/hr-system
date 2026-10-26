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

import { exportEmployeeListPDF } from "../src/utils/employeeExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf"),
);
const SERVICE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "SERVICE RECORD-template.pdf"),
);

const EMPLOYEE = {
  employee_id: 2843,
  first_name: "Juan",
  middle_name: "Santos",
  last_name: "Dela Cruz",
  full_name: "Juan Santos Dela Cruz",
  date_of_birth: "1990-04-12",
  employment_status_name: "Permanent",
  position_title: "Administrative Assistant",
  plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017",
  operating_unit_name: "Cordillera Administrative Region",
  place_name: "Baguio City",
};

const OTHER_EMPLOYEE = {
  ...EMPLOYEE,
  employee_id: 2844,
  first_name: "Ana",
  middle_name: "Reyes",
  last_name: "Santos",
  full_name: "Ana Reyes Santos",
  position_title: "Records Officer",
};

// Each employee's own history — the export must never mix them up.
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

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// Every text token of a page, decoded from its content streams (pdf-lib
// writes the values it draws as hex strings).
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

async function build(employees, serviceRecords) {
  const blob = await exportEmployeeListPDF(employees, "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
    serviceRecords,
    serviceTemplateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
  });

  const doc = await PDFDocument.load(await bytesOf(blob));
  const pages = [];

  for (let index = 0; index < doc.getPageCount(); index += 1) {
    pages.push(await pageText(doc, index));
  }

  return { blob, doc, pages };
}

const formPages = (pages) =>
  pages
    .map((text, index) => (text.includes("Issued in compliance") ? index : -1))
    .filter((index) => index !== -1);

test("the full export carries each employee's official Service Record form", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], SERVICE_RECORDS);

  assert.equal(
    formPages(pages).length,
    2,
    "every employee gets one Service Record form",
  );
});

test("the service record follows its own employee's data", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], SERVICE_RECORDS);
  const [firstFormPage] = formPages(pages);
  const secondEmployeePage = pages.findIndex((text) =>
    text.includes("2. Santos Ana Reyes"),
  );

  assert.ok(secondEmployeePage > -1, "the second employee's heading must be printed");
  assert.ok(
    firstFormPage < secondEmployeePage,
    "the first employee's form must sit before the second employee's data",
  );
  assert.ok(pages[0].includes("Dela Cruz Juan Santos"), "the first data pages start the file");
});

test("each form prints only the entries of its own employee", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], SERVICE_RECORDS);
  const [delaCruzForm, santosForm] = formPages(pages);

  // Dela Cruz: both of his entries, and none of Ana's.
  assert.ok(pages[delaCruzForm].includes("Dela Cruz"));
  assert.ok(pages[delaCruzForm].includes("2015-01-06"), "the first entry must be printed");
  assert.ok(pages[delaCruzForm].includes("Baguio City Office"));
  assert.ok(pages[delaCruzForm].includes("2020-06-01"), "the later entry must be printed");
  assert.ok(pages[delaCruzForm].includes("Manila Central Office"));
  assert.ok(
    !pages[delaCruzForm].includes("Cebu Field Office"),
    "another employee's entry must not appear on this form",
  );

  // Santos: her own entry only.
  assert.ok(pages[santosForm].includes("Santos"));
  assert.ok(pages[santosForm].includes("2019-03-01"));
  assert.ok(pages[santosForm].includes("Cebu Field Office"));
  assert.ok(
    !pages[santosForm].includes("Baguio City Office"),
    "the other employee's entry must not appear on this form",
  );
});

test("the employee's sections stay ahead of their service record", async () => {
  const withoutRecords = await build([EMPLOYEE], null);
  const withRecords = await build([EMPLOYEE], SERVICE_RECORDS);

  assert.ok(
    withRecords.pages.length > withoutRecords.pages.length,
    "the form adds pages to the export",
  );

  // Every field of the report is still printed, on the pages before the form.
  const [formPage] = formPages(withRecords.pages);
  const reportText = withRecords.pages.slice(0, formPage).join("\n");

  for (const label of [
    "PERSONAL INFORMATION",
    "EMPLOYMENT INFORMATION",
    "POSITION INFORMATION",
    "ASSIGNMENT INFORMATION",
    "CAREER / SERVICE INFORMATION",
  ]) {
    assert.ok(reportText.includes(label), `${label} must still be printed`);
  }
  assert.ok(reportText.includes("Administrative Assistant"), "the position is still printed");
});

test("an employee with no entries still gets the empty form", async () => {
  const { pages } = await build([EMPLOYEE], { 2843: [] });

  assert.equal(formPages(pages).length, 1);
  assert.ok(pages[formPages(pages)[0]].includes("Dela Cruz"));
});

test("without service record histories the export is the report only", async () => {
  const { pages } = await build([EMPLOYEE], null);

  assert.equal(formPages(pages).length, 0, "no form pages must be appended");
  assert.ok(pages[0].includes("Dela Cruz Juan Santos"));
});
