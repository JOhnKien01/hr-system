import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from "pdf-lib";

import { exportEmployeeListPDF } from "../src/utils/employeeExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf")
);
const SERVICE_RECORD_TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "SERVICE RECORD-template.pdf")
);

// A complete employee record, exactly as the API returns it.
const EMPLOYEE = {
  employee_id: 2843, official_employment_id: 91, first_name: "Juan", middle_name: "Santos",
  last_name: "Dela Cruz", full_name: "Juan Santos Dela Cruz", sex: "Male",
  date_of_birth: "1990-04-12", civil_status_code: "Married", citizenship_code: "Filipino",
  tin: "123456789", email_address: "juan.delacruz@dotr.gov.ph", mobile_number: "09171234567",
  residential_address: "12 Magallanes Drive, Baguio City", employment_type: "Official",
  employment_status_name: "Permanent", employment_status_id: 3, eligibility: "Career Eligible",
  origin_appointment: "2015-01-06", salary: 30000, step: 1, separation_date: null,
  separation_cause: null, position_id: 77, position_title: "Administrative Assistant",
  position_code: "DOTrB-ENG2", plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017", plantilla_id: 66,
  item_number: "66", plantilla_year: "2017", salary_grade: "12", position_level_name: "Technical",
  position_level_code: "T", designation: "Administrative Assistant", p_pa_attribute: "1",
  operating_unit_name: "Cordillera Administrative Region", operating_unit_id: 5,
  place_name: "Baguio City", place_id: 12, area_name: "Cordillera", area_code: "R",
  area_type_name: "Regional", area_type_code: "R", last_promotion: "2020-01-06",
  last_promotion_designation: "Administrative Officer I",
  suspension: [{ start_date: "2023-05-01", end_date: "2023-05-15", remarks: "Under investigation" }],
};

// The same record with values long enough to wrap over several lines.
const LONG_EMPLOYEE = {
  ...EMPLOYEE,
  residential_address:
    "12 Magallanes Drive, Camp 6, Baguio City, Benguet, 2600 — beside the regional office annex building",
  position_title: "Supervising Transportation Development Officer III",
  operating_unit_name: "Cordillera Administrative Region — Land Transportation Office",
};

// Every content stream of a page — the letterhead's own and the document's.
async function pageStreams(doc, index) {
  const page = doc.getPage(index);
  const resolved = doc.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];

  const streams = [];
  for (const ref of refs) {
    const stream = doc.context.lookup(ref);
    if (stream instanceof PDFRawStream) {
      streams.push(Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1"));
    }
  }
  return streams;
}

function decodeText(stream) {
  return [...stream.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)]
    .map((match) => {
      const hex = match[1];
      let text = "";
      for (let i = 0; i < hex.length; i += 2) {
        text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      }
      return text;
    })
    .join("\n");
}

async function wholeText(doc) {
  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    for (const stream of await pageStreams(doc, index)) {
      text += decodeText(stream) + "\n";
    }
  }
  return text;
}

async function build(employees) {
  const blob = await exportEmployeeListPDF(employees, "full", {
    save: false,
    templateBytes: TEMPLATE_BYTES,
    serviceTemplateBytes: SERVICE_RECORD_TEMPLATE_BYTES,
  });
  const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  return { blob, doc };
}

test("the full export prints the personal profile's fields", async () => {
  const { doc } = await build([EMPLOYEE]);
  const text = await wholeText(doc);

  for (const label of [
    "Full Name",
    "Date of Birth",
    "Position Title",
    "Plantilla Item No.",
    "Employment Status",
    "Operating Unit",
    "Place of Assignment",
  ]) {
    assert.ok(text.includes(label), `${label} must be printed`);
  }

  assert.ok(text.includes("Dela Cruz Juan Santos"), "the employee's name must be printed");
  assert.ok(text.includes("Administrative Assistant"), "the position must be printed");
  assert.ok(text.includes("Under investigation"), "the suspension must be printed");
});

test("the employee id is not printed in the export", async () => {
  const { doc } = await build([EMPLOYEE]);
  const text = await wholeText(doc);

  assert.ok(!text.includes("Employee ID"), "the employee id label must not be printed");
  assert.ok(!text.includes("2843"), "the employee id must not be printed");
});

test("a long record wraps instead of losing its values", async () => {
  const { doc } = await build([LONG_EMPLOYEE]);
  const text = await wholeText(doc);

  assert.ok(
    text.includes("Magallanes Drive, Camp 6, Baguio City, Benguet, 2600"),
    "the long address must be printed",
  );
  assert.ok(
    text.includes("Supervising Transportation Development Officer"),
    "the long position must be printed",
  );
});
