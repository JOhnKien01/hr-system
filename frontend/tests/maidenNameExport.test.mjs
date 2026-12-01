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
  buildPersonalXLSX,
  exportEmployeePersonalPDF,
} from "../src/utils/employeeExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PDF_TEMPLATE = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf"),
);
const XLSX_TEMPLATE = fs.readFileSync(
  path.join(
    here,
    "..",
    "public",
    "templates",
    "Export-template-with-header.csv.xlsx",
  ),
);

const EMPLOYEE = {
  employee_id: "2024-0001",
  full_name: "Juan Dela Cruz",
  first_name: "Juan",
  last_name: "Dela Cruz",
  sex: "Male",
  civil_status_code: "Single",
  maiden_name: "TEST",
};

const CASES = [
  { name: "male married with a saved maiden name", sex: "Male", civil_status_code: "Married", maiden_name: "TEST", display: false },
  { name: "male single with a saved maiden name", sex: "Male", civil_status_code: "Single", maiden_name: "TEST", display: false },
  { name: "female single with a saved maiden name", sex: "Female", civil_status_code: "Single", maiden_name: "TEST", display: false },
  { name: "female married with a saved maiden name", sex: "Female", civil_status_code: "Married", maiden_name: "TEST", display: true },
  { name: "female widowed with a saved maiden name", sex: "Female", civil_status_code: "Widowed", maiden_name: "TEST", display: true },
  { name: "female separated with a saved maiden name", sex: "Female", civil_status_code: "Separated", maiden_name: "TEST", display: true },
  { name: "female divorced with a saved maiden name", sex: "Female", civil_status_code: "Divorced", maiden_name: "TEST", display: true },
  { name: "female married with an empty maiden name", sex: "Female", civil_status_code: "Married", maiden_name: "", display: false },
  { name: "female married with a missing maiden name", sex: "Female", civil_status_code: "Married", maiden_name: null, display: false },
  { name: "female married with a whitespace-only maiden name", sex: "Female", civil_status_code: "Married", maiden_name: "   ", display: false },
  { name: "lowercase female married with a saved maiden name", sex: "female", civil_status_code: "married", maiden_name: "TEST", display: true },
  { name: "padded female widowed with a padded maiden name", sex: " Female ", civil_status_code: " Widowed ", maiden_name: "  TEST  ", display: true },
];

async function pdfText(employee) {
  const blob = await exportEmployeePersonalPDF(employee, {
    save: false,
    templateBytes: PDF_TEMPLATE,
  });
  const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  const page = doc.getPage(0);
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

const xlsxRows = async (employee) => {
  const bytes = await buildPersonalXLSX(XLSX_TEMPLATE, employee);
  const workbook = XLSX.read(bytes, { type: "array" });
  return XLSX.utils.sheet_to_json(
    workbook.Sheets[workbook.SheetNames[0]],
    { header: 1, blankrows: false, defval: "" },
  );
};

const maidenCell = (rows) =>
  rows.find((row) => row[0] === "Maiden Name")?.[3];

for (const item of CASES) {
  test(`the personal PDF maiden row follows sex and civil status: ${item.name}`, async () => {
    const text = await pdfText({ ...EMPLOYEE, ...item });
    assert.equal(
      text.includes("Maiden Name"),
      item.display,
      `Maiden Name row should ${item.display ? "print" : "be omitted"}`,
    );
    assert.equal(text.includes("TEST"), item.display);
  });

  test(`the personal XLSX maiden cell follows sex and civil status: ${item.name}`, async () => {
    const rows = await xlsxRows({ ...EMPLOYEE, ...item });
    assert.ok(maidenCell(rows) !== undefined, "the Maiden Name column must stay");
    assert.equal(maidenCell(rows), item.display ? "TEST" : "");
  });
}

test("the personal PDF puts an eligible maiden name directly below full name", async () => {
  const text = await pdfText({
    ...EMPLOYEE,
    sex: "Female",
    civil_status_code: "Married",
  });
  const positions = [
    text.indexOf("Juan Dela Cruz"),
    text.indexOf("Maiden Name"),
    text.indexOf("Sex"),
  ];
  assert.ok(
    positions[0] < positions[1] && positions[1] < positions[2],
    `expected full name < maiden name < sex, got ${positions}`,
  );
});

test("each export re-reads the latest saved sex and civil status", async () => {
  const employee = {
    ...EMPLOYEE,
    sex: "Male",
    civil_status_code: "Married",
    maiden_name: "TEST",
  };

  assert.ok(!(await pdfText(employee)).includes("Maiden Name"));
  assert.equal(maidenCell(await xlsxRows(employee)), "");

  // Edit Personal Information flips the stored sex, then the civil status.
  employee.sex = "Female";
  assert.ok((await pdfText(employee)).includes("Maiden Name"));
  assert.equal(maidenCell(await xlsxRows(employee)), "TEST");

  employee.civil_status_code = "Single";
  assert.ok(!(await pdfText(employee)).includes("Maiden Name"));
  assert.equal(maidenCell(await xlsxRows(employee)), "");
});
