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
import * as XLSX from "xlsx";

import {
  buildServiceRecordPDF,
  createServiceRecordDetails,
} from "../src/utils/serviceRecordForm.js";
import { buildServiceRecordXLSX } from "../src/utils/exportServiceRecordXLSX.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PDF_TEMPLATE = fs.readFileSync(
  path.join(here, "..", "public", "templates", "SERVICE RECORD-template.pdf"),
);
const XLSX_TEMPLATE = fs.readFileSync(
  path.join(here, "..", "public", "templates", "service-record-template.xlsx"),
);

const RECORD = {
  first_name: "Juan",
  last_name: "Dela Cruz",
  date_of_birth: "1990-04-12",
  sex: "Female",
  civil_status_code: "Married",
  maiden_name: "TEST TEST TEST",
  birthplace: "Baguio City",
};

const detailsFor = (record) => ({
  ...createServiceRecordDetails(record),
  familyName: record.last_name,
  givenName: record.first_name,
  middleName: "",
  dateOfBirth: record.date_of_birth,
});

const decodeHex = (hex) => {
  const clean = hex.replace(/\s+/g, "");
  let text = "";
  for (let i = 0; i + 1 < clean.length; i += 2) {
    text += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
  }
  return text;
};

async function pdfTexts(record, details) {
  const blob = await buildServiceRecordPDF(record, [], details, {
    templateBytes: PDF_TEMPLATE,
  });
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  const page = doc.getPage(0);
  const resolved = doc.context.lookup(page.node.Contents());
  const refs = resolved instanceof PDFArray ? resolved.asArray() : [resolved];
  let raw = "";
  for (const ref of refs) {
    const stream = doc.context.lookup(ref);
    if (!(stream instanceof PDFRawStream)) continue;
    raw += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
  }

  const texts = [];
  for (const block of raw.match(/BT[\s\S]*?ET/g) ?? []) {
    const position = /1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/.exec(block);
    const size = /\/Times-(?:Roman|Bold) ([\d.]+) Tf/.exec(block)?.[1];
    if (!position) continue;
    for (const match of block.matchAll(/<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
      texts.push({
        text: decodeHex(match[1]),
        x: Number(position[1]),
        y: Number(position[2]),
        size: size ? Number(size) : null,
      });
    }
  }
  return texts;
}

const xlsxSheet = async (record, details) => {
  const bytes = await buildServiceRecordXLSX(XLSX_TEMPLATE, record, [], details);
  const workbook = XLSX.read(bytes, { type: "array" });
  return workbook.Sheets.Sheet1;
};

const MAIDEN_CASES = [
  { name: "female married", sex: "Female", civil_status_code: "Married", maiden_name: "TEST TEST TEST", display: true },
  { name: "female widowed", sex: "Female", civil_status_code: "Widowed", maiden_name: "TEST TEST TEST", display: true },
  { name: "female separated", sex: "Female", civil_status_code: "Separated", maiden_name: "TEST TEST TEST", display: true },
  { name: "female divorced", sex: "Female", civil_status_code: "Divorced", maiden_name: "TEST TEST TEST", display: true },
  { name: "male married with a saved name", sex: "Male", civil_status_code: "Married", maiden_name: "TEST TEST TEST", display: false },
  { name: "female single", sex: "Female", civil_status_code: "Single", maiden_name: "TEST TEST TEST", display: false },
  { name: "female married with an empty name", sex: "Female", civil_status_code: "Married", maiden_name: "", display: false },
];

for (const item of MAIDEN_CASES) {
  test(`the Service Record PDF maiden value follows the saved record: ${item.name}`, async () => {
    const record = { ...RECORD, ...item };
    const texts = await pdfTexts(record, detailsFor(record));
    const found = texts.find((entry) => entry.text === "TEST TEST TEST");

    assert.equal(Boolean(found), item.display, `maiden value should ${item.display ? "print" : "be absent"}`);
    if (found) {
      assert.equal(found.y, 803, "the value sits on the name-field baseline");
      assert.ok(found.x > 431.6, "the value stays right of the middle-name box");
    }
  });

  test(`the Service Record XLSX maiden value follows the saved record: ${item.name}`, async () => {
    const record = { ...RECORD, ...item };
    const sheet = await xlsxSheet(record, detailsFor(record));

    assert.equal(sheet.G11?.v ?? "", item.display ? "TEST TEST TEST" : "");
    assert.match(String(sheet.G12?.v ?? ""), /\(If married woman, give also full/, "the instruction stays above the value");
    assert.match(String(sheet.G13?.v ?? ""), /maiden name\)/);
  });
}

for (const item of [
  { name: "saved birthplace", birthplace: "Baguio City", expected: "Baguio City" },
  { name: "empty birthplace", birthplace: "", expected: "" },
]) {
  test(`the Service Record PDF uses the saved birthplace: ${item.name}`, async () => {
    const record = { ...RECORD, maiden_name: "", birthplace: item.birthplace };
    const texts = await pdfTexts(record, detailsFor(record));
    const found = texts.find((entry) => entry.text === item.expected && entry.y === 768);

    if (item.expected) {
      assert.ok(found, "the birthplace prints on the Place of Birth baseline");
      assert.ok(found.x > 252.2 && found.x < 405.8, "it stays inside the place-of-birth box");
    } else {
      assert.ok(!texts.some((entry) => entry.text === "Baguio City"), "no stale birthplace prints");
    }
  });

  test(`the Service Record XLSX uses the saved birthplace: ${item.name}`, async () => {
    const record = { ...RECORD, maiden_name: "", birthplace: item.birthplace };
    const sheet = await xlsxSheet(record, detailsFor(record));
    assert.equal(sheet.D14?.v ?? "", item.expected);
  });
}

test("a birthplace updated in Personal Information is exported after reopening the editor", async () => {
  const original = { ...RECORD, birthplace: "Baguio City" };
  const updated = { ...original, birthplace: "Pudtol, Apayao" };
  // The page rebuilds the editor details from the refreshed record.
  const reopenedDetails = detailsFor(updated);

  const pdfTextsResult = await pdfTexts(updated, reopenedDetails);
  assert.ok(
    pdfTextsResult.some((entry) => entry.text === "Pudtol, Apayao" && entry.y === 768),
    "the PDF uses the latest saved birthplace",
  );
  assert.ok(!pdfTextsResult.some((entry) => entry.text === "Baguio City"));

  const sheet = await xlsxSheet(updated, reopenedDetails);
  assert.equal(sheet.D14?.v, "Pudtol, Apayao");
});

test("an older record keeps its birthplace when no details are edited", async () => {
  const record = { ...RECORD, birthplace: "La Trinidad, Benguet" };
  const pdfTextsResult = await pdfTexts(record, null);
  assert.ok(pdfTextsResult.some((entry) => entry.text === "La Trinidad, Benguet"));

  const sheet = await xlsxSheet(record, null);
  assert.equal(sheet.D14?.v, "La Trinidad, Benguet");
});

test("the service workbook writes certification into the new template's block", async () => {
  const bytes = await buildServiceRecordXLSX(XLSX_TEMPLATE, RECORD, [], {
    certificationDate: "2026-11-25",
    signatoryName: "AIRA TERRESSA V. BATAC",
    signatoryPosition: "OIC Chief, Human Resource Management Section",
  });
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets.Sheet1;

  assert.equal(sheet.B32?.v, "2026-11-25");
  assert.equal(sheet.E32?.v, "AIRA TERRESSA V. BATAC");
  assert.equal(sheet.E33?.v, "OIC Chief, Human Resource Management Section");
});

test("the export editor starts with the saved birthplace", () => {
  const details = createServiceRecordDetails({
    first_name: "Juan",
    last_name: "Dela Cruz",
    date_of_birth: "1990-04-12",
    birthplace: "BAGUIO CITY",
  });

  assert.equal(details.placeOfBirth, "BAGUIO CITY");
  assert.equal(createServiceRecordDetails({ birthplace: null }).placeOfBirth, "");
});

test("a long birthplace is shrunk to fit the Place of Birth box", async () => {
  const record = { ...RECORD, birthplace: "Municipality of Baguio, Cordillera Administrative Region" };
  const texts = await pdfTexts(record, detailsFor(record));
  const entry = texts.find((item) => item.text === record.birthplace);

  assert.ok(entry, "the full birthplace still prints");
  assert.ok(entry.size < 9.4, `expected a smaller font, got ${entry.size}`);
});
