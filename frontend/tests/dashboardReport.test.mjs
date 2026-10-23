import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";

import {
  buildOverviewReport,
  exportOverviewPDF,
  getGenderColor,
  getStatusColor,
} from "../src/utils/dashboardReport.js";
import { buildRetirementRows } from "../src/utils/retirement.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// The official letterhead the report is drawn on.
const TEMPLATE_BYTES = fs.readFileSync(
  path.join(here, "..", "public", "templates", "Export-template.pdf"),
);

// A dashboard state shaped exactly like the page's own state.
const STATE = {
  statistics: {
    totalEmployees: 48,
    officialCount: 40,
    contractCount: 8,
    vacantPlantilla: 5,
    promotions: 3,
  },
  employeeStatus: [
    { label: "Permanent", count: 30 },
    { label: "Casual", count: 10 },
    { label: "Contract of Service", count: 8 },
  ],
  gender: [
    { label: "Male", count: 20 },
    { label: "Female", count: 28 },
  ],
  cosJoRows: [
    { label: "COS Male", count: 2, color: "#2563eb", pctBase: 5 },
    { label: "COS Female", count: 3, color: "#ec4899", pctBase: 5 },
    { label: "JO Male", count: 1, color: "#0891b2", pctBase: 3 },
    { label: "JO Female", count: 2, color: "#a855f7", pctBase: 3 },
    { label: "COS Unspecified", count: 0, color: "#6b7280", pctBase: 5 },
  ],
  recentPromotions: [
    {
      id: 1,
      name: "Juan Dela Cruz",
      position: "Administrative Officer I",
      date: "2026-03-04",
    },
    { id: 2, name: "Maria Santos", position: "Clerk III", date: "2026-02-01" },
  ],
  upcomingBirthdays: [
    { id: 1, name: "Ana Cruz", position: "Clerk III", date: "October 15" },
  ],
  retirement: {
    rows: [
      {
        employeeId: 7,
        fullName: "Pedro Reyes",
        age: 63,
        category: "Optional",
        dobLabel: "January 5, 1963",
        milestone: new Date(2028, 0, 5),
        milestoneReached: false,
      },
      {
        employeeId: 8,
        fullName: "Rosa Lim",
        age: 66,
        category: "Mandatory",
        dobLabel: "June 1, 1960",
        milestone: new Date(2025, 5, 1),
        milestoneReached: true,
      },
    ],
    tabLabel: "Optional Retirement (60–64)",
    search: "pedro",
  },
};

const NOW = new Date(2026, 9, 23, 14, 5);

const block = (report, kind, title) =>
  report.blocks.find(
    (item) => item.kind === kind && (!title || item.title === title),
  );

// Every string drawn in the document, page by page. The letterhead renderer
// writes text as hex strings; parenthesised strings are read too.
async function documentText(blob) {
  const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  const pages = [];

  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const contents = doc.context.lookup(doc.getPage(index).node.Contents());
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    let raw = "";

    for (const ref of refs) {
      const stream = doc.context.lookup(ref);
      if (!(stream instanceof PDFRawStream)) continue;
      raw += Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
    }

    const strings = [];

    for (const match of raw.matchAll(/<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
      const hex = match[1].replace(/\s+/g, "");
      let text = "";
      for (let i = 0; i < hex.length; i += 2) {
        text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
      }
      strings.push(text);
    }

    for (const match of raw.matchAll(/\(((?:\\.|[^()\\])*)\)\s*Tj/g)) {
      strings.push(match[1].replace(/\\([()\\])/g, "$1"));
    }

    pages.push(strings);
  }

  return { doc, pages, text: pages.flat().join(" | ") };
}

test("the report carries the dashboard's own figures", () => {
  const report = buildOverviewReport(STATE, { now: NOW });

  assert.equal(report.title, "HUMAN RESOURCE OVERVIEW");

  // The headline first — the letterhead above it carries the agency.
  assert.deepEqual(report.blocks[0], {
    kind: "title",
    text: "HUMAN RESOURCE OVERVIEW",
    note: "Generated: October 23, 2026 at 2:05 PM",
  });

  const cards = report.blocks[1];
  assert.equal(cards.kind, "stats");
  assert.deepEqual(
    cards.items.map((item) => [item.label, item.value]),
    [
      ["Total Employees", 48],
      ["Employees", 40],
      ["Contract of Service / Job Order Employees", 8],
      ["Vacant Positions", 5],
      ["Promotions This Year", 3],
    ],
  );

  // Sections in the order the dashboard reads.
  assert.deepEqual(
    report.blocks.slice(2).map((item) => item.title),
    [
      "Employee Status",
      "Recent Promotions",
      "Upcoming Birthdays",
      "Employee Population",
      "Contract of Service / Job Order Population",
      "Contract of Service / Job Order Summary",
      "Retirement Monitoring",
    ],
  );
});

test("the charts' shares are computed from the same counts", () => {
  const report = buildOverviewReport(STATE, { now: NOW });

  const status = block(report, "doughnut", "Employee Status");
  assert.deepEqual(
    status.slices.map((slice) => [slice.label, slice.value, +slice.percent.toFixed(1)]),
    [
      ["Permanent", 30, 62.5],
      ["Casual", 10, 20.8],
      ["Contract of Service", 8, 16.7],
    ],
  );
  assert.equal(status.slices[0].color, getStatusColor("Permanent"));
  assert.equal(status.totalLabel, "Total Employees");

  const population = block(report, "doughnut", "Employee Population");
  assert.deepEqual(
    population.slices.map((slice) => [slice.label, +slice.percent.toFixed(1)]),
    [
      ["Male", 41.7],
      ["Female", 58.3],
    ],
  );
  assert.equal(population.slices[1].color, getGenderColor("Female"));

  // Each COS / JO row shares against its own population, as the card does.
  const cosJo = block(
    report,
    "doughnut",
    "Contract of Service / Job Order Population",
  );
  assert.deepEqual(
    cosJo.slices.map((slice) => [slice.label, slice.value, +slice.percent.toFixed(1)]),
    [
      ["COS Male", 2, 40.0],
      ["COS Female", 3, 60.0],
      ["JO Male", 1, 33.3],
      ["JO Female", 2, 66.7],
      ["COS Unspecified", 0, 0.0],
    ],
  );

  const summary = block(
    report,
    "stats",
    "Contract of Service / Job Order Summary",
  );
  assert.deepEqual(
    summary.items.map((item) => [item.label, item.value]),
    [
      ["Combined Total Population", 8],
      ["Total COS Population", 5],
      ["Total JO Population", 3],
    ],
  );
});

test("lists keep the dashboard's rows, including the retirement filter", () => {
  const report = buildOverviewReport(STATE, { now: NOW });

  const promotions = block(report, "table", "Recent Promotions");
  assert.deepEqual(promotions.rows[0], [
    "Juan Dela Cruz",
    "Administrative Officer I",
    "2026-03-04",
  ]);

  const birthdays = block(report, "table", "Upcoming Birthdays");
  assert.equal(birthdays.note, "October 2026", "the month the card opens on");
  assert.deepEqual(birthdays.rows[0], ["Ana Cruz", "Clerk III", "October 15"]);

  const retirement = block(report, "table", "Retirement Monitoring");
  assert.match(retirement.note, /Optional Retirement \(60–64\)/);
  assert.match(retirement.note, /Search: “pedro”/);
  assert.deepEqual(retirement.rows[0], [
    "Pedro Reyes",
    "63",
    "January 5, 1963",
    "Optional (60–64)",
    "Turns 65 on January 5, 2028",
  ]);
  assert.equal(retirement.rows[1][3], "Mandatory (65)");
  assert.equal(retirement.rows[1][4], "Reached 65 on June 1, 2025");
});

test("empty dashboard data still lays out a complete report", () => {
  const report = buildOverviewReport(
    {
      statistics: {
        totalEmployees: 0,
        officialCount: 0,
        contractCount: 0,
        vacantPlantilla: 0,
        promotions: 0,
      },
      employeeStatus: [],
      gender: [],
      cosJoRows: [],
      recentPromotions: [],
      upcomingBirthdays: [],
      retirement: { rows: [], tabLabel: "All" },
    },
    { now: NOW },
  );

  assert.equal(block(report, "doughnut", "Employee Status").slices.length, 0);
  assert.equal(block(report, "table", "Recent Promotions").rows.length, 0);
  assert.equal(block(report, "table", "Recent Promotions").emptyText, "No recent promotions.");
  assert.equal(
    block(report, "table", "Upcoming Birthdays").emptyText,
    "No upcoming birthdays.",
  );
  assert.equal(
    block(report, "table", "Retirement Monitoring").emptyText,
    "No employees match.",
  );
});

test("the PDF is the official letterhead, A4 portrait, with every section", async () => {
  const blob = await exportOverviewPDF(STATE, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
  });

  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, "application/pdf");

  const { doc, text } = await documentText(blob);
  const { width, height } = doc.getPage(0).getSize();

  assert.ok(Math.abs(width - 595.32) < 0.2, "A4 portrait width");
  assert.ok(Math.abs(height - 841.92) < 0.2, "A4 portrait height");

  // Every page is the letterhead: the four agency logos travel with it.
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const resources = doc.getPage(index).node.Resources();
    const xobjects = resources && resources.lookup(PDFName.of("XObject"));
    const images = xobjects instanceof PDFDict ? xobjects.keys().length : 0;
    assert.equal(images, 4, `page ${index + 1} keeps the letterhead logos`);
  }

  for (const heading of [
    "HUMAN RESOURCE OVERVIEW",
    "EMPLOYEE STATUS",
    "RECENT PROMOTIONS",
    "UPCOMING BIRTHDAYS",
    "EMPLOYEE POPULATION",
    "CONTRACT OF SERVICE / JOB ORDER POPULATION",
    "CONTRACT OF SERVICE / JOB ORDER SUMMARY",
    "RETIREMENT MONITORING",
  ]) {
    assert.ok(text.includes(heading), `${heading} must be printed`);
  }

  // The figures, the shares and the people themselves.
  for (const value of ["48", "40", "62.5", "41.7", "58.3"]) {
    assert.ok(text.includes(value), `${value} must be printed`);
  }
  assert.ok(text.includes("Juan Dela Cruz"));
  assert.ok(text.includes("Ana Cruz"));
  assert.ok(text.includes("Pedro Reyes"));
  assert.ok(text.includes("Turns 65 on January 5, 2028"));

  // Page numbers on every page, under the letterhead's own footer.
  assert.ok(text.includes("Page 1 of"), "the first page is numbered");
  assert.ok(
    text.includes(`Page ${doc.getPageCount()} of ${doc.getPageCount()}`),
    "the last page is numbered",
  );
});

test("an empty dashboard prints its messages instead of blank areas", async () => {
  const blob = await exportOverviewPDF(
    {
      statistics: {
        totalEmployees: 0,
        officialCount: 0,
        contractCount: 0,
        vacantPlantilla: 0,
        promotions: 0,
      },
      employeeStatus: [],
      gender: [],
      cosJoRows: [],
      recentPromotions: [],
      upcomingBirthdays: [],
      retirement: { rows: [], tabLabel: "All" },
    },
    { save: false, now: NOW, templateBytes: TEMPLATE_BYTES },
  );

  const { doc, text } = await documentText(blob);

  assert.ok(doc.getPageCount() >= 1);
  assert.ok(text.includes("No records"), "the rings say they are empty");
  assert.ok(text.includes("No recent promotions."));
  assert.ok(text.includes("No upcoming birthdays."));
  assert.ok(text.includes("No employees match."));
});

test("long names are wrapped, never cut off", async () => {
  const longName =
    "Maria Concepcion Dela Cruz Santos Villanueva de los Reyes y Fernandez";
  const blob = await exportOverviewPDF(
    {
      ...STATE,
      recentPromotions: [
        { id: 1, name: longName, position: "Administrative Officer V", date: "2026-03-04" },
      ],
    },
    { save: false, now: NOW, templateBytes: TEMPLATE_BYTES },
  );

  const { text } = await documentText(blob);
  // Split over cell lines, so the words appear in order rather than as one
  // run — every part must still be there.
  for (const word of longName.split(" ")) {
    assert.ok(text.includes(word), `${word} must be printed`);
  }
});

test("the retirement rows are the card's rows", () => {
  const today = new Date(2026, 9, 23);
  const rows = buildRetirementRows(
    [
      { employee_id: 1, full_name: "Too Young", date_of_birth: "1980-01-01" },
      { employee_id: 2, full_name: "Optional", date_of_birth: "1964-12-31" },
      { employee_id: 3, full_name: "Mandatory", date_of_birth: "1958-05-20" },
      { employee_id: 4, full_name: "No Birth Date", date_of_birth: null },
    ],
    today,
  );

  assert.deepEqual(
    rows.map((row) => [row.fullName, row.age, row.category]),
    [
      ["Optional", 61, "Optional"],
      ["Mandatory", 68, "Mandatory"],
    ],
  );
  assert.equal(rows[1].milestoneReached, true);
  assert.equal(rows[0].milestoneReached, false);
  assert.equal(rows[0].dobLabel, "December 31, 1964");
});
