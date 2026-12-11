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
const LEAVE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.pdf"),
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
    leaveTemplateBytes: LEAVE_RECORD_TEMPLATE_BYTES,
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

const personalPages = (pages) =>
  pages
    .map((text, index) => (text.includes("PERSONAL INFORMATION") ? index : -1))
    .filter((index) => index !== -1);

const suspensionPages = (pages) =>
  pages
    .map((text, index) => (text.includes("SUSPENSION HISTORY") ? index : -1))
    .filter((index) => index !== -1);

test("the full export is the profile's three documents per employee", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], SERVICE_RECORDS);

  assert.equal(
    personalPages(pages).length,
    2,
    "every employee gets their Personal Information document",
  );
  assert.equal(
    formPages(pages).length,
    2,
    "every employee gets one Service Record form",
  );
  assert.equal(
    suspensionPages(pages).length,
    2,
    "every employee gets their Suspension Records document",
  );
});

test("each employee's documents stay in the profile's order", async () => {
  const { pages } = await build([EMPLOYEE, OTHER_EMPLOYEE], SERVICE_RECORDS);
  const [firstPersonal] = personalPages(pages);
  const [firstForm] = formPages(pages);
  const [firstSuspension] = suspensionPages(pages);
  const secondPersonal = pages.findIndex(
    (text, index) =>
      index > firstSuspension && text.includes("PERSONAL INFORMATION"),
  );

  assert.ok(firstPersonal < firstForm, "Personal Information precedes the Service Record");
  assert.ok(firstForm < firstSuspension, "the Service Record precedes the suspensions");
  assert.ok(
    firstSuspension < secondPersonal,
    "the next employee's documents start after the first employee's",
  );
  assert.ok(pages[firstPersonal].includes("Juan Santos Dela Cruz"));
  assert.ok(pages[secondPersonal].includes("Ana Reyes Santos"));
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

test("the personal profile stays ahead of its service record and suspensions", async () => {
  const withRecords = await build([EMPLOYEE], SERVICE_RECORDS);

  const [personal] = personalPages(withRecords.pages);
  const [form] = formPages(withRecords.pages);
  const [suspension] = suspensionPages(withRecords.pages);

  assert.ok(withRecords.pages[form].includes("Baguio City Office"), "the entries reach the form");
  assert.ok(personal < form, "Personal Information comes first");
  assert.ok(form < suspension, "the Service Record comes before the suspensions");
  assert.ok(
    withRecords.pages[personal].includes("Administrative Assistant"),
    "the position is printed on the personal document",
  );
});

test("an employee with no entries still gets the empty profile documents", async () => {
  const { pages } = await build([EMPLOYEE], { 2843: [] });

  assert.equal(personalPages(pages).length, 1);
  assert.equal(formPages(pages).length, 1);
  assert.equal(suspensionPages(pages).length, 1);
  assert.ok(pages[formPages(pages)[0]].includes("Dela Cruz"));
  assert.ok(pages.some((text) => text.includes("No suspension records on file.")));
});

test("without service record histories the export still has all three documents", async () => {
  const { pages } = await build([EMPLOYEE], null);

  assert.equal(formPages(pages).length, 1, "the empty Service Record form is still appended");
  assert.equal(personalPages(pages).length, 1);
  assert.equal(suspensionPages(pages).length, 1);
  assert.ok(pages[0].includes("Juan Santos Dela Cruz"));
});
