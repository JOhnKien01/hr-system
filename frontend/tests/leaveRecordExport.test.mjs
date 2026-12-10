import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as XLSX from "xlsx";
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import {
  buildLeaveRecordPDF,
  buildLeaveRecordXLSX,
  leaveRecordTables,
  periodDateText,
  sortLeaveRecords,
} from "../src/utils/leaveRecordExport.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PDF_TEMPLATE = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.pdf"),
);
const XLSX_TEMPLATE = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Leave record template.xlsx"),
);

const EMPLOYEE = {
  first_name: "Juan",
  middle_name: "Santos",
  last_name: "Dela Cruz",
  operating_unit_name: "Administrative Division",
  place_name: "Land Transportation Office",
  origin_appointment: "2020-01-06",
};

const RECORDS = [
  {
    period: "2025-02",
    particulars: "Sick leave",
    slDays: 1,
    slEarned: 1.25,
    slAbsWithPay: 1,
    slBalance: 0.25,
    dateTaken: "2025-02-10",
    reference: "APP-2025-002",
  },
  {
    period: "2024-12",
    particulars: "Vacation leave",
    vlFlDays: 2,
    vlEarned: 1.25,
    vlAbsWithPay: 2,
    vlBalance: 0.75,
    dateTaken: "2024-12-05",
    reference: "APP-2024-001",
  },
  {
    period: "2025-03",
    particulars: "Monetization",
    leaveType: "VL",
    vlEarned: 0,
    vlAbsWithPay: 2,
    vlBalance: -1.25,
    dateTaken: "2025-03-01",
  },
  {
    period: "2025-04",
    particulars: "Vacation leave",
    vlFlDays: 1,
    vlEarned: 1.25,
    vlAbsWithPay: 1,
    vlBalance: 0.25,
    dateTaken: "2025-04-05",
    reference: "APP-2025-004",
  },
];

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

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

test("leave records are ordered oldest to newest", () => {
  assert.deepEqual(
    sortLeaveRecords(RECORDS).map((record) => record.period),
    ["2024-12", "2025-02", "2025-03", "2025-04"],
  );
});

test("records are grouped into one table per year with its carried balances", () => {
  const tables = leaveRecordTables(RECORDS);

  assert.deepEqual(
    tables.map((table) => [table.year, table.records.length]),
    [["2024", 1], ["2025", 3]],
  );
  assert.deepEqual(tables[0].opening, { vl: 0, sl: 0 });
  assert.deepEqual(tables[0].closing, { vl: -0.75, sl: 0 });
  assert.deepEqual(tables[1].opening, { vl: -0.75, sl: 0 });
  assert.deepEqual(tables[1].closing, { vl: -2.5, sl: 0.25 });
});

test("the period column shows the month and the covered days", () => {
  assert.equal(
    periodDateText({ periodStart: "2025-01-01", periodEnd: "2025-01-31" }),
    "January 1-31",
  );
  assert.equal(
    periodDateText({ periodStart: "2025-01-10", periodEnd: "2025-01-12" }),
    "January 10-12",
  );
  assert.equal(periodDateText({ dateTaken: "2025-02-10" }), "February 10");
  assert.equal(
    periodDateText({ periodStart: "2024-12-28", periodEnd: "2025-01-03" }),
    "December 28-January 3",
  );
  assert.equal(periodDateText({ period: "2024-02" }), "February 1-29");
});

test("the leave XLSX prints a shaded year row, its balances and its entries", async () => {
  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, RECORDS);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  assert.equal(workbook.SheetNames[0], "Dela Cruz, Juan", "the tab is named for the employee");
  assert.equal(sheet.A8.v, "Dela Cruz");
  assert.equal(sheet.E8.v, "Juan");
  assert.equal(sheet.I8.v, "S.");
  assert.equal(sheet.K8.v, "Land Transportation Office", "Division/Office is the place of assignment");
  assert.equal(
    sheet.P8.v,
    "December 5, 2024",
    "1st Day of Service defaults to the ledger's oldest date",
  );

  // 2024 table.
  assert.equal(sheet.A14.v, "2024");
  assert.equal(sheet.B15.v, "BALANCE");
  assert.equal(sheet.J15.v, 0);
  assert.equal(sheet.N15.v, 0);
  assert.equal(sheet.A16.v, "December 5");
  assert.equal(sheet.B16.v, 2);
  assert.equal(sheet.J16.v, -0.75);
  assert.equal(sheet.P16.v, "December 5, 2024;\nAPP-2024-001", "the reference wraps below the date");
  assert.equal(sheet.A17.v, "Total Balance for the year");
  assert.equal(sheet.J17.v, -0.75);

  // 2025 table.
  assert.equal(sheet.A18.v, "2025");
  assert.equal(sheet.B19.v, "BALANCE");
  assert.equal(sheet.J19.v, -0.75);
  assert.equal(sheet.A20.v, "February 10");
  assert.equal(sheet.C20.v, 1);
  assert.equal(sheet.N20.v, 0.25);
  assert.equal(sheet.P20.v, "February 10, 2025;\nAPP-2025-002");
  // A monetization has no period: its date lives in Date & Action only.
  assert.equal(sheet.A21?.v ?? "", "");
  assert.equal(sheet.B21.v, "MONETIZATION");
  assert.equal(sheet.J21.v, -2.75);
  assert.equal(sheet.P21.v, "March 1, 2025");
  assert.equal(sheet.A22.v, "April 5");
  assert.equal(sheet.A23.v, "Total Balance for the year");
  assert.equal(sheet.J23.v, -2.5);
  assert.equal(sheet.N23.v, 0.25);
  // The certification block closes the sheet five rows later.
  assert.equal(sheet["!ref"], "A1:P28");
  assert.equal(sheet.A25.v, "Date Certified:");
  assert.equal(sheet.K27.v, "AIRA TERRESSA V. BATAC");
});

test("the header and certification follow the details edited in the export sidebar", async () => {
  const details = {
    divisionOffice: "Human Resource Management Section",
    firstDayOfService: "2019-03-04",
    certificationDate: "2026-12-10",
    signatoryName: "MARIA S. SANTOS",
    signatoryPosition: "Chief, Human Resource Management Section",
  };

  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, RECORDS, details);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  assert.equal(sheet.K8.v, "Human Resource Management Section");
  assert.equal(sheet.P8.v, "March 4, 2019");

  // The certification closes the sheet, under the last year's total.
  assert.equal(sheet.A25.v, "Date Certified:");
  assert.equal(sheet.D25.v, "December 10, 2026");
  assert.equal(sheet.K25.v, "Certified correct by:");
  assert.equal(sheet.K27.v, "MARIA S. SANTOS");
  assert.equal(sheet.K28.v, "Chief, Human Resource Management Section");
  assert.equal(sheet["!ref"], "A1:P28");

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, RECORDS, details);
  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);

  assert.ok(text.includes("Human Resource Management Section"), "the edited office is printed");
  assert.ok(text.includes("March 4, 2019"), "the edited 1st day of service is printed");
  assert.ok(text.includes("Certified correct by:"));
  assert.ok(text.includes("MARIA S. SANTOS"));
  assert.ok(text.includes("December 10, 2026"));
});

test("a sick-leave monetization leaves the vacation-leave columns empty", async () => {
  const records = [
    {
      period: "2025-05",
      particulars: "Monetization",
      leaveType: "SL",
      slEarned: 10.5,
      slAbsWithPay: 1,
      slBalance: 9.5,
      vlBalance: 4.25,
      dateTaken: "2025-05-20",
    },
  ];

  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, records);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  assert.equal(sheet.A16?.v ?? "", "");
  assert.equal(sheet.B16.v, "MONETIZATION");
  for (const column of ["H", "I", "J", "K"]) {
    assert.equal(sheet[`${column}16`]?.v ?? "", "", `${column}16 stays blank`);
  }
  assert.equal(sheet.L16.v, 10.5);
  assert.equal(sheet.M16.v, 1);
  assert.equal(sheet.N16.v, 9.5);
  assert.equal(sheet.N17.v, 9.5);

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);
  assert.ok(text.includes("MONETIZATION"));
  assert.ok(text.includes("9.500"), "the sick-leave balance is printed");
  assert.ok(!text.includes("4.250"), "the vacation-leave balance stays blank");
});

test("empty figures stay blank instead of printing zero", async () => {
  const records = [
    { period: "2025-07", particulars: "Credited", vlEarned: 1.25, dateTaken: "2025-07-01" },
    {
      period: "2025-08",
      particulars: "Monetization",
      leaveType: "VL",
      vlEarned: 0,
      vlAbsWithPay: 2,
      dateTaken: "2025-08-15",
    },
  ];

  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, records);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  // Credited month: earned and balance print, the absence columns stay blank.
  assert.equal(sheet.A16.v, "July 1");
  assert.equal(sheet.H16.v, 1.25);
  assert.equal(sheet.I16?.v ?? "", "");
  assert.equal(sheet.J16.v, 1.25);
  assert.equal(sheet.L16?.v ?? "", "");
  assert.equal(sheet.M16?.v ?? "", "");

  // Monetization still prints its 0 earned and the days it consumed.
  assert.equal(sheet.H17.v, 0);
  assert.equal(sheet.I17.v, 2);

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);
  assert.ok(text.includes("1.250"));
  assert.ok(text.includes("-0.750"), "the monetization is carried into the balance");
});

test("the leave XLSX spreads MONETIZATION over the whole particulars block", async () => {
  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, RECORDS);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const merges = sheet["!merges"] || [];

  // Row 21 is the 2025 monetization (row 19 opened the 2025 balance).
  const monetizationRow = merges.find(
    (merge) => merge.s.r === 20 && merge.s.c === 1,
  );
  assert.ok(monetizationRow, "the monetization row is merged");
  assert.equal(monetizationRow.e.c, 6, "it spans FL/ML through OTHERS");
  // The two BALANCE lines are merged over the same block, and the signatory's
  // name and position are each merged over the right-hand columns.
  const tableMerges = merges.filter((merge) => merge.s.r >= 13);
  assert.equal(tableMerges.filter((merge) => merge.s.c === 1).length, 3);
  assert.equal(tableMerges.filter((merge) => merge.s.c === 10).length, 2);
});

test("Date & Action prints the entered leave dates and stays blank without them", async () => {
  const records = [
    {
      period: "2025-11",
      particulars: "Credited",
      vlEarned: 1.25,
      periodStart: "2025-11-01",
      periodEnd: "2025-11-30",
      particularDates: { vlFlDays: ["2025-11-09"] },
      particularRemarks: { general: "Medical certificate filed" },
      reference: "REF-1",
    },
    {
      period: "2025-12",
      particulars: "Credited",
      vlEarned: 1.25,
      periodStart: "2025-12-01",
      periodEnd: "2025-12-31",
    },
  ];

  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, records);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  assert.equal(
    sheet.P16.v,
    "FL/ML November 9, 2025;\nMedical certificate\nfiled; REF-1",
    "Date & Action wraps inside its own column instead of running right",
  );
  assert.equal(sheet.P17?.v ?? "", "", "a month with no leave dates stays blank");

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);
  assert.ok(text.includes("FL/ML November 9, 2025"));
});

test("the leave PDF prints every year table with its balance and total", async () => {
  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, RECORDS);
  assert.equal(blob.type, "application/pdf");

  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.equal(doc.getPageCount(), 1);

  const text = await pageText(doc, 0);
  assert.ok(text.includes("Dela Cruz"));
  assert.ok(text.includes("2024"));
  assert.ok(text.includes("December 5"));
  assert.ok(text.includes("2025"));
  assert.ok(text.includes("BALANCE"));
  assert.ok(text.includes("Total Balance for the year"));
  assert.ok(text.includes("MONETIZATION"));
  assert.ok(text.includes("April 5"));
  assert.ok(text.includes("March 1, 2025"), "the monetization date sits in Date & Action");
});

test("the leave PDF adds rows below the template and continues on a new page", async () => {
  const records = Array.from({ length: 42 }, (_, index) => ({
    period: index < 30 ? "2023-06" : "2024-06",
    particulars: "Vacation leave",
    vlFlDays: 1,
    vlEarned: 1.25,
    vlAbsWithPay: 1,
    vlBalance: 0.25,
    dateTaken: index < 30 ? "2023-06-05" : "2024-06-05",
  }));

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));

  // The full table leaves no room for the certification under it, so that
  // gets its own page.
  assert.equal(doc.getPageCount(), 3);
  const first = await pageText(doc, 0);
  const second = await pageText(doc, 1);
  const third = await pageText(doc, 2);

  assert.ok(first.includes("2023"));
  assert.ok(first.includes("Dela Cruz"));
  assert.ok(second.includes("2024"));
  assert.ok(!second.includes("Dela Cruz"), "the name is printed only on the first page");
  assert.ok(third.includes("Certified correct by:"));
  assert.ok(third.includes("Date Certified:"));
});
