import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from "pdf-lib";

import { exportEmployeeListPDF } from "../src/utils/employeeExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));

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

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

// Every content stream of a page.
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

// The text tokens a page draws, in drawing order. Each token is one drawn
// line of a cell; joining them with spaces rebuilds the wrapped cell text.
async function pageTokens(doc, index) {
  const tokens = [];
  for (const stream of await pageStreams(doc, index)) {
    for (const match of stream.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
      const hex = match[1];
      let text = "";
      for (let i = 0; i < hex.length; i += 2) {
        text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      }
      tokens.push(text);
    }
  }
  return tokens;
}

async function wholeText(doc) {
  const tokens = [];
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    tokens.push(...(await pageTokens(doc, index)));
  }
  return tokens.join(" ").replace(/\s+/g, " ").trim();
}

async function build(employees, options = {}) {
  const blob = await exportEmployeeListPDF(employees, "full", {
    save: false,
    ...options,
  });
  const doc = await PDFDocument.load(await bytesOf(blob));
  return { blob, doc };
}

test("the full export prints the FULL_DATA_INFO template columns and the employee's data", async () => {
  const { doc } = await build([EMPLOYEE]);
  const text = await wholeText(doc);

  for (const label of [
    "PLANTILLA INFORMATION",
    "PERSONAL INFORMATION",
    "APPOINTMENT INFORMATION",
    "SUSPENSION RECORDS",
    "LEAVE RECORDS",
    "TOTAL SUSPENSION IN MONTHS",
    "Full Name",
    "Date of Birth",
    "POSITION TITLE",
    "Employment Status",
    "OPERATING UNIT",
    "PLACE OF ASSIGNMENT",
  ]) {
    assert.ok(text.includes(label), `${label} must be printed`);
  }

  assert.ok(text.includes("Juan"), "the employee's first name must be printed");
  assert.ok(text.includes("Cruz"), "the employee's surname must be printed");
  assert.ok(text.includes("Male"), "the sex must be printed");
  assert.ok(text.includes("Permanent"), "the employment status must be printed");
  assert.ok(text.includes("14 days"), "the suspension total must be printed");
  assert.ok(
    !text.includes("CONTACT INFORMATION"),
    "the contact information group must not be printed",
  );
  assert.ok(!text.includes("EMAIL ADDRESS"), "the email column must not be printed");
  assert.ok(!text.includes("MOBILE NUMBER"), "the mobile column must not be printed");
  assert.ok(
    !text.includes("RESIDENTIAL ADDRESS"),
    "the address column must not be printed",
  );
});

test("the employee id is not printed in the export", async () => {
  const { doc } = await build([EMPLOYEE]);
  const text = await wholeText(doc);

  assert.ok(!text.includes("Employee ID"), "the employee id label must not be printed");
  assert.ok(!/\b2843\b/.test(text), "the employee id must not be printed");
});

test("a long record wraps instead of losing its values", async () => {
  const { doc } = await build([LONG_EMPLOYEE]);
  const text = await wholeText(doc);

  const compact = text.replace(/\s+/g, "");
  assert.ok(
    compact.includes("SupervisingTransportationDevelopmentOfficerIII"),
    "the long position must be printed",
  );
  assert.ok(
    compact.includes("CordilleraAdministrativeRegion"),
    "the long operating unit must be printed",
  );
});

test("the data cells are centred in their columns", async () => {
  const source = fs.readFileSync(
    path.join(here, "..", "src", "utils", "exportFullPlantillaPDF.js"),
    "utf8",
  );

  assert.match(source, /x: left \+ Math\.max\(0, \(width - textWidth\) \/ 2\)/);
  assert.match(source, /const centerY = top - height \/ 2/);
});

test("the full export prints the suspension total as months and days", async () => {
  const employee = {
    ...EMPLOYEE,
    suspension: [
      { start_date: "2023-05-01", end_date: "2023-05-15", remarks: "" },
      { start_date: "2024-01-01", end_date: "2024-02-01", remarks: "" },
    ],
  };
  const { doc } = await build([employee], {
    suspensions: { [employee.employee_id]: employee.suspension },
  });

  const text = await wholeText(doc);
  assert.ok(text.includes("1 month and 14 days"), "months and days must be printed");
});
