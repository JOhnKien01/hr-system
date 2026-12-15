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
  assert.equal(sheet.A17.v, "TOTAL BALANCE");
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
  assert.equal(sheet.A23.v, "TOTAL BALANCE");
  assert.equal(sheet.J23.v, -2.5);
  assert.equal(sheet.N23.v, 0.25);
  // The certification block closes the sheet five rows later.
  assert.equal(sheet["!ref"], "A1:P28");
  assert.equal(sheet.A25.v, "Date Prepared:");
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
  assert.equal(sheet.A25.v, "Date Prepared:");
  assert.equal(sheet.D25.v, "December 10, 2026");
  assert.equal(sheet.K25.v, "Prepared by:");
  assert.equal(sheet.K27.v, "MARIA S. SANTOS");
  assert.equal(sheet.K28.v, "Chief, Human Resource Management Section");
  assert.equal(sheet["!ref"], "A1:P28");

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, RECORDS, details);
  const doc = await PDFDocument.load(await bytesOf(blob));
  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    text += await pageText(doc, index);
  }

  assert.ok(text.includes("Human Resource Management Section"), "the edited office is printed");
  assert.ok(text.includes("March 4, 2019"), "the edited 1st day of service is printed");
  assert.ok(text.includes("Prepared by:"));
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

test("a monetization above 10 days prints its reason and date in Date & Action", async () => {
  const records = [
    { period: "2025-01", particulars: "Credited", vlEarned: 15, dateTaken: "2025-01-01" },
    {
      period: "2025-02",
      particulars: "Monetization",
      leaveType: "VL",
      vlEarned: 0,
      vlAbsWithPay: 11,
      vlAbsWithoutPay: "testing",
      vlBalance: 4,
      dateTaken: "2025-02-11",
    },
  ];

  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, records);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  // Row 17 is the monetization: its days stay in ABS W/P, the reason does not
  // repeat in ABS UND W/O PAY, and both the date and reason sit in Date & Action.
  assert.equal(sheet.I17.v, 11);
  assert.equal(sheet.K17?.v ?? "", "", "ABS UND W/O PAY stays blank");
  assert.equal(sheet.P17.v, "February 11, 2025;\ntesting");

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));
  const text = await pageText(doc, 0);
  assert.ok(text.includes("testing"), "the reason is printed");
  assert.ok(text.includes("February 11, 2025"), "the date is printed");
});

test("a monetization of 10 days or fewer keeps its date alone in Date & Action", async () => {
  const records = [
    {
      period: "2025-02",
      particulars: "Monetization",
      leaveType: "VL",
      vlEarned: 0,
      vlAbsWithPay: 10,
      vlBalance: 5,
      dateTaken: "2025-02-11",
    },
  ];

  const bytes = await buildLeaveRecordXLSX(XLSX_TEMPLATE, EMPLOYEE, records);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  assert.equal(sheet.P16.v, "February 11, 2025");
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
  assert.equal(tableMerges.filter((merge) => merge.s.c === 10).length, 4);

  // The total rows collapse the blank runs like the on-screen footer: the
  // label spans A:I, the gap before the SL balance is K:M, and O:P follows it.
  for (const row of [16, 22]) {
    assert.ok(merges.find((m) => m.s.r === row && m.s.c === 0 && m.e.c === 8));
    assert.ok(merges.find((m) => m.s.r === row && m.s.c === 10 && m.e.c === 12));
    assert.ok(merges.find((m) => m.s.r === row && m.s.c === 14 && m.e.c === 15));
  }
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

test("the leave PDF prints on A4 landscape pages", async () => {
  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, RECORDS);
  const doc = await PDFDocument.load(await bytesOf(blob));

  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const { width, height } = doc.getPage(index).getSize();
    assert.ok(Math.abs(width - 841.89) < 0.01, "page width is A4 landscape");
    assert.ok(Math.abs(height - 595.28) < 0.01, "page height is A4 landscape");

    const content = await pageText(doc, index);
    const shift = /1 0 0 1 ([-\d.]+) ([-\d.]+) cm/.exec(content);
    assert.ok(Math.abs(Number(shift[1]) - 36) < 0.01, "0.5 inch left margin");
  }
  assert.ok((await pageText(doc, 0)).includes("Dela Cruz"));
});

async function headerTopMargin(doc, index) {
  const content = await pageText(doc, index);
  const shift = /1 0 0 1 ([-\d.]+) ([-\d.]+) cm/.exec(content);
  const scale = /([-\d.]+) 0 0 [-\d.]+ 0 0 cm/.exec(content);
  const logo =
    /([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) cm\s*\/Image\d+ Do/.exec(
      content,
    );
  assert.ok(shift && scale && logo, `the official logo is drawn on page ${index}`);
  const logoTop =
    Number(shift[2]) + Number(scale[1]) * (Number(logo[6]) + Number(logo[4]));
  return doc.getPage(index).getSize().height - logoTop;
}

test("the leave PDF header sits at the top of every A4 page", async () => {
  const records = Array.from({ length: 42 }, (_, index) => ({
    period: index < 30 ? "2023-06" : "2024-06",
    particulars: "Vacation leave",
    vlEarned: 1.25,
    dateTaken: index < 30 ? "2023-06-05" : "2024-06-05",
  }));

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.ok(doc.getPageCount() > 1, "a long ledger continues onto more pages");

  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const margin = await headerTopMargin(doc, index);
    assert.ok(
      margin > 8 && margin < 24,
      `page ${index} header top margin is ${margin}pt`,
    );
  }
});

async function contentYs(doc, index) {
  const content = await pageText(doc, index);
  const shift = /1 0 0 1 ([-\d.]+) ([-\d.]+) cm/.exec(content);
  const scale = /([-\d.]+) 0 0 [-\d.]+ 0 0 cm/.exec(content);
  assert.ok(shift && scale, "the page transform is present");

  const ys = [];
  for (const match of content.matchAll(/([-\d.]+) ([-\d.]+) m/g)) {
    const y = Number(match[2]);
    if (Math.abs(y) > 1) ys.push(Number(shift[2]) + Number(scale[1]) * y);
  }
  return [...new Set(ys)].sort((left, right) => right - left);
}

test("the leave PDF repeats the agency footer on every page", async () => {
  const records = Array.from({ length: 42 }, (_, index) => ({
    period: "2026-11",
    particulars: "Vacation leave",
    vlEarned: 1.25,
    dateTaken: `2026-11-${String((index % 30) + 1).padStart(2, "0")}`,
  }));
  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.ok(doc.getPageCount() > 1);

  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const content = await pageText(doc, index);
    assert.ok(content.includes("A7 Swamp, 3K Building"), `page ${index} footer line 1`);
    assert.ok(content.includes("Betag, La Trinidad, Benguet"), `page ${index} footer line 2`);
    const line = /1 0 0 1 ([-\d.]+) ([-\d.]+) Tm\s+A7 Swamp/.exec(content);
    assert.ok(line, `page ${index} footer is drawn`);
    const shift = /1 0 0 1 ([-\d.]+) ([-\d.]+) cm/.exec(content);
    const scale = /([-\d.]+) 0 0 [-\d.]+ 0 0 cm/.exec(content);
    const pageY = Number(shift[2]) + Number(scale[1]) * Number(line[2]);
    assert.ok(pageY > 30 && pageY < 60, `page ${index} footer sits in the 1 inch margin`);

    const positionOf = (text) => {
      const match = new RegExp(`1 0 0 1 ([-\\d.]+) ${line[2]} Tm\\s+${text.replace(/[()]/g, "\\$&")}`).exec(content);
      assert.ok(match, `page ${index} has ${text}`);
      return Number(shift[1]) + Number(scale[1]) * Number(match[1]);
    };
    const address = positionOf("A7 Swamp");
    const office = positionOf("Regional Director");
    const phone = positionOf("(074) 661 1481");
    assert.ok(address < office && office < phone, "address, office and phone run left to right");

    // The ledger's own edges are the footer's boundaries.
    const tableLeft = Number(shift[1]) + Number(scale[1]) * 18.984;
    const tableRight = Number(shift[1]) + Number(scale[1]) * 986.16;
    assert.ok(Math.abs(address - tableLeft) < 1, "address starts at the table's left edge");
    assert.ok(phone < tableRight, "phone stays inside the table's right edge");
    assert.ok(office > tableLeft && office < tableRight, "office is centred inside the table");
  }
});

function tableLineYs(content) {
  const ys = [];
  for (const match of content.matchAll(/([-\d.]+) ([-\d.]+) m\n([-\d.]+) ([-\d.]+) l\nS/g)) {
    const y1 = Number(match[2]);
    const y2 = Number(match[4]);
    if (Math.abs(y1 - y2) < 0.1) ys.push(y1);
  }
  return [...new Set(ys)].sort((a, b) => a - b);
}

test("row height stays the same across continuation pages", async () => {
  const records = Array.from({ length: 30 }, (_, index) => ({
    period: "2026-11",
    particulars: "Vacation leave",
    vlEarned: 1.25,
    dateTaken: `2026-11-${String(index + 1).padStart(2, "0")}`,
  }));

  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, records);
  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.equal(doc.getPageCount(), 2);

  const recordRowGap = async (index) => {
    const ys = tableLineYs(await pageText(doc, index));
    return Math.min(...ys.slice(1).map((y, at) => y - ys[at]).filter((gap) => gap > 10));
  };
  const first = await recordRowGap(0);
  const second = await recordRowGap(1);
  assert.ok(Math.abs(first - second) < 0.5, `row heights match (${first} vs ${second})`);
});

test("long Date & Action text grows its row without shrinking the font", async () => {
  const base = {
    period: "2025-01",
    particulars: "Vacation leave",
    vlEarned: 1.25,
    dateTaken: "2025-01-05",
  };
  const plain = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, [base]);
  const detailed = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, [
    {
      ...base,
      reference: "APP-2025-0001 HRMO CERTIFIED LEAVE APPLICATION APPROVED",
      particularRemarks: {
        general: "APPROVED VIA OFFICE MEMORANDUM CIRCULAR NUMBER TWENTY FOUR",
      },
    },
  ]);

  const rowGaps = async (blob) => {
    const doc = await PDFDocument.load(await bytesOf(blob));
    const ys = tableLineYs(await pageText(doc, 0));
    return ys.slice(1).map((y, index) => y - ys[index]).filter((gap) => gap > 10);
  };
  const plainGaps = await rowGaps(plain);
  const detailedGaps = await rowGaps(detailed);

  // The default 16.04pt row grows only when wrapped text needs the space.
  assert.ok(!plainGaps.some((gap) => gap > 40), "a short row stays compact");
  assert.ok(detailedGaps.some((gap) => gap > 40), "a long row grows to fit its text");

  const text = await pageText(await PDFDocument.load(await bytesOf(detailed)), 0);
  assert.ok(text.includes("APP-2025-0001"), "the wrapped reference is printed");
  assert.ok(text.includes("APPROVED"), "the wrapped remark is printed");

  const content = await pageText(await PDFDocument.load(await bytesOf(detailed)), 0);
  const sizes = [...content.matchAll(/(\d+(?:\.\d+)?) Tf/g)].map((match) => Number(match[1]));
  assert.ok(Math.min(...sizes) >= 7.2, "no text is shrunk below the cell font size");
});

test("the leave PDF prints every year table with its balance and total", async () => {
  const blob = await buildLeaveRecordPDF(PDF_TEMPLATE, EMPLOYEE, RECORDS);
  assert.equal(blob.type, "application/pdf");

  const doc = await PDFDocument.load(await bytesOf(blob));
  assert.ok(doc.getPageCount() >= 1);

  let text = "";
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    text += await pageText(doc, index);
  }
  assert.ok(text.includes("Dela Cruz"));
  assert.ok(text.includes("2024"));
  assert.ok(text.includes("December 5"));
  assert.ok(text.includes("2025"));
  assert.ok(text.includes("BALANCE"));
  assert.ok(text.includes("TOTAL BALANCE"));
  assert.ok(text.includes("MONETIZATION"));
  assert.ok(text.includes("April 5"));
  assert.ok(text.includes("March 1") && text.includes("2025"), "the monetization date sits in Date & Action");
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

  // The expanded rows use the printable height, so 42 entries fit on two
  // pages and the certification closes the second one.
  assert.equal(doc.getPageCount(), 2);
  const first = await pageText(doc, 0);
  const second = await pageText(doc, 1);

  assert.ok(first.includes("2023"));
  assert.ok(second.includes("2024"));
  assert.ok(second.includes("Dela Cruz"), "the name repeats on continuation pages");
  assert.ok(second.includes("Prepared by:"));
  assert.ok(second.includes("Date Prepared:"));
});
