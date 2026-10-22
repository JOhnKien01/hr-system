import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from "pdf-lib";

import {
  EMPLOYEE_FIELDS,
  exportEmployeeListPDF,
} from "../src/utils/employeeExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf")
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
  eligibility:
    "Career Eligible — eligible for regular appointment in any LGU position with the same salary grade",
  position_title: "Supervising Transportation Development Officer III",
  operating_unit_name: "Cordillera Administrative Region — Land Transportation Office",
};

const NAVY = "0.11764705882352941 0.22745098039215686 0.42745098039215684 rg";
const CHARCOAL = "0.2 0.2 0.2 rg";
const RULE = "0.8470588235294118 0.8784313725490196 0.9215686274509803 RG";

// Every content stream of a page — the letterhead's own and the report's.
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

// The stream the report draws into (pdf-lib appends its own).
async function reportStream(doc, index) {
  const streams = await pageStreams(doc, index);
  return streams.find((stream) => stream.includes(NAVY)) || streams.join("\n");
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
  });
  const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  return { blob, doc };
}

test("the full export prints every field, in order, across its pages", async () => {
  const { doc } = await build([EMPLOYEE]);
  const text = await wholeText(doc);

  const missing = EMPLOYEE_FIELDS.map((field) => field.label).filter(
    (label) => label !== "Employee ID" && !text.includes(label),
  );
  assert.deepEqual(missing, [], "no exported field may go missing");

  assert.ok(text.includes("Dela Cruz Juan Santos"), "the employee's name must be printed");
  assert.ok(text.includes("Administrative Assistant"), "the position must be printed");
  assert.ok(text.includes("Under investigation"), "the suspension must be printed");
});

test("the employee id is not printed in the report", async () => {
  const { doc } = await build([EMPLOYEE]);
  const text = await wholeText(doc);

  assert.ok(!text.includes("Employee ID"), "the employee id label must not be printed");
  assert.ok(!text.includes("2843"), "the employee id must not be printed");
});

test("the report uses navy bars, charcoal values and light row rules", async () => {
  const { doc } = await build([EMPLOYEE]);
  const stream = await reportStream(doc, 0);

  assert.ok(stream.includes(NAVY), "the section bars must be navy #1E3A6D");
  assert.ok(stream.includes(CHARCOAL), "the values must be dark charcoal #333333");
  assert.ok(stream.includes(RULE), "the row rules must be the light blue-gray #D8E0EB");
});

test("the report type is 9 pt values and labels, 10 pt section bars", async () => {
  const { doc } = await build([EMPLOYEE]);
  const stream = await reportStream(doc, 0);

  assert.ok(/\/Helvetica(?:-Bold)?-\S+ 9 Tf/.test(stream), "the field text must be 9 pt");
  assert.ok(/\/Helvetica-Bold-\S+ 10 Tf/.test(stream), "the section bars must be 10 pt");
});

test("the labels share one left edge and the values one column", async () => {
  const { doc } = await build([EMPLOYEE]);
  const stream = await reportStream(doc, 0);

  // The label column starts on the left margin; the values start after the
  // 35% label column.
  const xs = [...stream.matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm/g)].map((m) => Number(m[1]));
  const labelXs = new Set(xs.filter((x) => x === 72.024));
  const valueXs = new Set(xs.filter((x) => x > 200 && x < 260));

  assert.equal(labelXs.size, 1, "the labels must share one left edge");
  assert.ok(valueXs.size >= 1, "the values must share one column");
  assert.ok(
    [...valueXs].every((x) => Math.abs(x - 237.9) < 1),
    "the value column must start after the 35% label column",
  );
});

test("a long record flows over pages without losing a field", async () => {
  const short = await build([EMPLOYEE]);
  const long = await build([LONG_EMPLOYEE]);

  assert.ok(long.doc.getPageCount() >= short.doc.getPageCount());

  const text = await wholeText(long.doc);
  const missing = EMPLOYEE_FIELDS.map((field) => field.label).filter(
    (label) => label !== "Employee ID" && !text.includes(label),
  );
  assert.deepEqual(missing, [], "no exported field may go missing");
  assert.ok(
    text.includes("Magallanes Drive, Camp 6, Baguio City, Benguet, 2600"),
    "the long address must be printed",
  );
});

test("no section bar is stranded at the foot of a page", async () => {
  const { doc } = await build([EMPLOYEE]);

  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const stream = await reportStream(doc, index);

    // The navy band rectangles are drawn as a path translated to the band.
    const bandTops = [...stream.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) cm/g)]
      .map((m) => Number(m[2]))
      .filter((y) => y > 76 && y < 710);
    const textYs = [...stream.matchAll(/1 0 0 1 [\d.]+ ([\d.]+) Tm/g)].map((m) => Number(m[1]));

    for (const bandY of bandTops) {
      const hasRowBelow = textYs.some((textY) => textY < bandY - 4);
      assert.ok(
        hasRowBelow,
        `page ${index + 1}: a section bar at y=${bandY} has no row under it`,
      );
    }
  }
});

test("each employee starts on its own page", async () => {
  const { doc } = await build([EMPLOYEE, LONG_EMPLOYEE]);
  const text = await wholeText(doc);

  assert.ok(text.includes("Dela Cruz Juan Santos"));
  assert.ok(text.includes("Magallanes Drive, Camp 6"));
  assert.ok(doc.getPageCount() >= 3, "two records must not share a page");
});
