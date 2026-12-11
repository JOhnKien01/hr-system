import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import {
  buildServiceRecordPDF,
  createServiceRecordDetails,
  SERVICE_RECORD_DEFAULTS,
  SERVICE_RECORD_DETAIL_FIELDS,
} from "../src/utils/serviceRecordForm.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const templatePath = path.resolve(
  testDirectory,
  "../public/templates/SERVICE RECORD-template.pdf",
);
const templateBytes = fs.readFileSync(templatePath);

test("service record details default the signatory name and position", () => {
  const details = createServiceRecordDetails({});

  assert.equal(details.signatoryName, "AIRA TERRESSA V. BATAC");
  assert.equal(
    details.signatoryPosition,
    "OIC Chief, Human Resource Management Section",
  );
  assert.equal(details.signatoryName, SERVICE_RECORD_DEFAULTS.signatoryName);
  assert.equal(details.signatoryPosition, SERVICE_RECORD_DEFAULTS.signatoryPosition);
});

test("service record details default the certification date to today", () => {
  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");

  assert.equal(createServiceRecordDetails({}).certificationDate, today);
});

test("service record details normalize birthdates for native date inputs", () => {
  assert.equal(
    createServiceRecordDetails({
      date_of_birth: "1963-04-22T00:00:00.000Z",
    }).dateOfBirth,
    "1963-04-22",
  );
});

test("service record date fields identify themselves for native date inputs", () => {
  assert.equal(
    SERVICE_RECORD_DETAIL_FIELDS.find((field) => field.key === "dateOfBirth").type,
    "date",
  );
  assert.equal(
    SERVICE_RECORD_DETAIL_FIELDS.find((field) => field.key === "certificationDate").type,
    "date",
  );
});

async function createPdf(serviceRecords = []) {
  const blob = await buildServiceRecordPDF(
    {
      first_name: "Daisy Gay",
      middle_name: "Payadkeo",
      last_name: "Acierto",
    },
    serviceRecords,
    {
      familyName: "Acierto",
      givenName: "Daisy Gay",
      middleName: "Payadkeo",
      dateOfBirth: "December 14, 1992",
      placeOfBirth: "Pudtol, Apayao",
    },
    { templateBytes },
  );
  return PDFDocument.load(await blob.arrayBuffer());
}

async function pageContent(pdf, index) {
  const page = pdf.getPage(index);
  const resolved = pdf.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];
  let content = "";

  for (const ref of refs) {
    const stream = pdf.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;
    content += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
  }

  return content;
}

async function pageText(pdf, index) {
  return (await pageContent(pdf, index)).replace(/<([0-9A-Fa-f\s]+)>\s*Tj/g, (_, hex) => {
    const clean = hex.replace(/\s+/g, "");
    let output = "";
    for (let offset = 0; offset < clean.length; offset += 2) {
      output += String.fromCharCode(parseInt(clean.slice(offset, offset + 2), 16));
    }
    return output;
  });
}

test("service record export uses A4 page dimensions", async () => {
  const pdf = await createPdf();
  const page = pdf.getPage(0);

  assert.ok(Math.abs(page.getWidth() - 595.28) < 1);
  assert.ok(Math.abs(page.getHeight() - 841.89) < 1);
});

test("service record export repeats the agency footer inside the table edges", async () => {
  const records = Array.from({ length: 45 }, () => ({
    date_from: "2020-01-01",
    designation: "Clerk",
    status: "Permanent",
  }));
  const pdf = await createPdf(records);
  assert.ok(pdf.getPageCount() > 1);

  for (let index = 0; index < pdf.getPageCount(); index += 1) {
    const text = await pageText(pdf, index);
    assert.ok(text.includes("A7 Swamp, 3K Building"), `page ${index} address`);
    assert.ok(text.includes("Regional Director"), `page ${index} office`);
    assert.ok(text.includes("(074) 661 1481"), `page ${index} phone`);
    assert.ok(text.includes("Betag, La Trinidad, Benguet"), `page ${index} second line`);

    const address = /1 0 0 1 ([-\d.]+) ([-\d.]+) Tm\s+A7 Swamp/.exec(text);
    const phone = /1 0 0 1 ([-\d.]+) ([-\d.]+) Tm\s+\(074\) 661 1481/.exec(text);
    assert.ok(address && phone, `page ${index} footer is drawn`);
    assert.ok(Math.abs(Number(address[1]) - 54) < 1, "address starts at the table's left edge");
    assert.ok(Number(phone[1]) < 558, "phone stays inside the table's right edge");
  }
});

test("service record export restores the middle-name underline", async () => {
  const pdf = await createPdf();
  const content = await pageContent(pdf, 0);

  assert.match(content, /335\.3 797\.03 m\s+431\.6 797\.03 l\s+S/);
});

test("service record export prints only the date portion of an ISO birthdate", async () => {
  const blob = await buildServiceRecordPDF(
    { date_of_birth: "1963-04-22T00:00:00.000Z" },
    [],
    { dateOfBirth: "1963-04-22T00:00:00.000Z" },
    { templateBytes },
  );
  const pdf = await PDFDocument.load(await blob.arrayBuffer());
  const text = await pageText(pdf, 0);

  assert.ok(text.includes("1963-04-22"));
  assert.ok(!text.includes("T00:00:00"));
});

test("service record export formats a calendar-selected certification date", async () => {
  const blob = await buildServiceRecordPDF(
    {},
    [],
    { certificationDate: "2026-10-23" },
    { templateBytes },
  );
  const pdf = await PDFDocument.load(await blob.arrayBuffer());
  const text = await pageText(pdf, 0);

  assert.ok(text.includes("October 23, 2026"));
  assert.ok(!text.includes("2026-10-23"));
});

test("service record export omits records without visible data", async () => {
  const pdf = await createPdf([
    {},
    { designation: "   " },
    {
      date_from: "01/01/2020",
      date_to: "12/31/2020",
      designation: "Records Clerk",
      status: "Permanent",
      salary: "100",
      station: "Main Office",
      leave_without_pay: "5",
      separation_cause: "Resigned",
    },
  ]);
  const text = await pageText(pdf, 0);

  assert.ok(text.includes("01/01/2020"));
  assert.ok(text.includes("Records Clerk"));
  assert.ok(!text.includes("Present"));
  assert.ok(!text.includes("None"));
});

test("service record table ends after the last populated row", async () => {
  const pdf = await createPdf([{ date_from: "01/01/2020", designation: "Records Clerk" }]);
  const content = await pageContent(pdf, 0);

  assert.match(content, /54 690\.13 m\n54 690\.13 m\n54 617\.13 l\nS/);
  assert.doesNotMatch(content, /54 605\.73 m\n54 605\.73 m\n558 605\.73 l\nS/);
});

test("service record certification block follows the last table row", async () => {
  const pdf = await createPdf([{ date_from: "01/01/2020", designation: "Records Clerk" }]);
  const text = await pageText(pdf, 0);

  const lastRowIndex = text.lastIndexOf("Records Clerk");
  const complianceIndex = text.lastIndexOf("Issued in compliance");
  const certificationIndex = text.lastIndexOf("CERTIFIED CORRECT:");

  assert.ok(lastRowIndex < complianceIndex);
  assert.ok(complianceIndex < certificationIndex);
});

test("service record certification block appears only after the final table page", async () => {
  const serviceRecords = Array.from({ length: 35 }, (_, index) => ({
    date_from: `${String(index + 1).padStart(2, "0")}/01/2015`,
    date_to: "12/31/2015",
    designation: `Administrative Aide ${index + 1}`,
    status: "Permanent",
    salary: "155,052.00pa",
    station: "Regional Office",
  }));
  const pdf = await createPdf(serviceRecords);

  assert.ok(pdf.getPageCount() > 1);
  const pageTexts = await Promise.all(
    Array.from({ length: pdf.getPageCount() }, (_, index) => pageText(pdf, index)),
  );
  const footerPages = pageTexts
    .map((text, index) => (text.includes("Issued in compliance") ? index : -1))
    .filter((index) => index !== -1);

  assert.deepEqual(footerPages, [pdf.getPageCount() - 1]);
});

test("service record export paginates rows by wrapped content height", async () => {
  const serviceRecords = Array.from({ length: 35 }, (_, index) => ({
    date_from: `${String(index + 1).padStart(2, "0")}/01/2015`,
    date_to: "12/31/2015",
    designation: "Administrative Aide III",
    status: "Permanent",
    salary: "155,052.00pa",
    station: `Regional Office Assignment STATION-${String(index + 1).padStart(2, "0")}`,
    leave_without_pay: "None",
    separation_cause: "",
  }));
  const pdf = await createPdf(serviceRecords);

  assert.ok(pdf.getPageCount() > 1);

  const pageTexts = await Promise.all(
    Array.from({ length: pdf.getPageCount() }, (_, index) => pageText(pdf, index)),
  );
  serviceRecords.forEach((record, index) => {
    const pageIndex = pageTexts.findIndex((text) => text.includes(record.date_from));
    assert.notEqual(pageIndex, -1, `record ${index + 1} date must be printed`);
    assert.ok(
      pageTexts[pageIndex].includes(`STATION-${String(index + 1).padStart(2, "0")}`),
      `record ${index + 1} must stay on one page`,
    );
  });
});
