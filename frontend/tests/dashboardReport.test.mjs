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
  DEFAULT_OVERVIEW_SECTIONS,
  OVERVIEW_SECTIONS,
  OVERVIEW_SECTION_KEYS,
  buildOverviewReport,
  exportOverviewPDF,
  getGenderColor,
  getStatusColor,
  sectionSelectionState,
  toggleOptionSelection,
  toggleSectionSelection,
  vacancyCode,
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
  // Every birthday on record — the export's monthly sections draw from it.
  allBirthdays: [
    {
      id: 1,
      name: "Ana Cruz",
      position: "Clerk III",
      month: 9,
      date: "October 15",
    },
  ],
  // The roster the detail lists are drawn from — the Employees page's own
  // rows and the Contract of Service list.
  officialEmployees: [
    {
      employee_id: "E-1",
      full_name: "Juan Dela Cruz",
      position_title: "Administrative Officer I",
      plantilla_item_no: "OSEC-DOTrB-123-456-2024",
      employment_status_name: "Permanent",
      place_name: "Regional Office",
    },
    {
      employee_id: "E-2",
      full_name: "Maria Santos",
      position_title: "Clerk III",
      plantilla_item_no: "OSEC-DOTrB-124-457-2024",
      employment_status_name: "Permanent",
      place_name: "LTO Benguet District Office",
    },
    {
      employee_id: "E-3",
      full_name: "Ana Cruz",
      position_title: "Clerk II",
      plantilla_item_no: "OSEC-DOTrB-125-458-2024",
      employment_status_name: "Casual",
      // No place recorded: the report prints the system's missing-value label.
      place_name: null,
    },
    {
      employee_id: "E-4",
      full_name: "Nora Aide",
      position_title: "Utility Worker",
      plantilla_item_no: "OSEC-DOTrB-126-459-2024",
      employment_status_name: null,
      plantilla_place_name: "LTO Abra District Office",
    },
  ],
  contractEmployees: [
    {
      employee_id: "C-1",
      full_name: "Pedro Reyes",
      position: "Driver",
      employment_status_name: "Contract of Service",
      engagement_date: "2024-01-05",
      separation_date: "2024-12-31",
    },
    {
      employee_id: "C-2",
      full_name: "Rosa Lim",
      position: "Utility",
      employment_status_name: "Job Order",
      engagement_date: "2024-02-01",
      separation_date: null,
    },
    // The same person listed twice by the contract query — the report lists
    // them once.
    {
      employee_id: "C-1",
      full_name: "Pedro Reyes",
      position: "Driver",
      employment_status_name: "Contract of Service",
      engagement_date: "2024-01-05",
      separation_date: "2024-12-31",
    },
  ],
  // The plantilla's own place_assignment row — plantilla_place_name — is the
  // place of assignment; operating_unit_name is a different thing.
  vacantPositions: [
    {
      plantilla_id: 1,
      position_title: "Administrative Officer II",
      position_code: "123",
      item_number: "456",
      plantilla_year: "2024",
      salary_grade_value: "15",
      operating_unit_name: "Land Transportation Office",
      plantilla_place_name: "LTO ABRA DISTRICT OFFICE",
      office_code: "OSEC-DOTrB",
    },
    {
      plantilla_id: 2,
      position_title: "Clerk I",
      position_code: "321",
      item_number: "654",
      plantilla_year: "2024",
      salary_grade_value: "6",
      operating_unit_name: "General Administrative Support Services",
      plantilla_place_name: "REGIONAL OFFICE",
      office_code: null,
    },
    {
      // No place recorded: the report leaves it blank rather than printing
      // the operating unit as if it were the assignment.
      plantilla_id: 3,
      position_title: "Clerk II",
      position_code: "322",
      item_number: "655",
      plantilla_year: "2024",
      salary_grade_value: "8",
      operating_unit_name: "General Administrative Support Services",
      plantilla_place_name: null,
      office_code: "OSEC-DOTrB",
    },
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

const sectionFor = (key) =>
  OVERVIEW_SECTIONS.find((section) => section.key === key);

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
      ["Total Official Employees", 48],
      ["Permanent Employees", 40],
      ["Contract of Service / Job Order Employees", 8],
      ["Vacant Plantilla Positions", 5],
      ["Promotions This Year", 3],
    ],
  );

  // The summary blocks, in the order the dashboard reads. (The default now
  // also carries the detail lists; their order is asserted separately.)
  const summaryTitles = [
    "Employee Status",
    "Recent Promotions",
    "October Birthdays",
    "Permanent Employee Population",
    "Contract of Service / Job Order Population",
    "Contract of Service / Job Order Summary",
    "Retirement Monitoring",
  ];
  assert.deepEqual(
    report.blocks
      .map((item) => item.title)
      .filter((title) => summaryTitles.includes(title)),
    summaryTitles,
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

  const population = block(report, "doughnut", "Permanent Employee Population");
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

  const birthdays = block(report, "table", "October Birthdays");
  assert.equal(birthdays.note, "October 2026", "the month the card opens on");
  assert.deepEqual(birthdays.rows[0], ["Ana Cruz", "Not Specified", "October 15"]);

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

// Every birthday on record, spread across the calendar for the month rules.
const BIRTHDAYS = [
  { id: 1, name: "Ana Cruz", position: "Clerk III", month: 9, date: "October 15" },
  { id: 2, name: "Bea Dizon", position: "Clerk I", month: 9, date: "October 3" },
  { id: 3, name: "Carlo Reyes", position: "Driver", month: 9, date: "October 28" },
  { id: 4, name: "Deo Lim", position: "Utility Worker", month: 10, date: "November 12" },
  { id: 5, name: "Ella Santos", position: "Administrative Officer I", month: 0, date: "January 5" },
  { id: 6, name: "Fern Cruz", position: "Clerk II", month: 2, date: "March 3" },
  { id: 7, name: "Gina Dizon", position: "Clerk III", month: 2, date: "March 12" },
  { id: 8, name: "Hal Reyes", position: "Driver", month: 11, date: "December 28" },
  // The same person listed twice — a monthly section shows them once.
  { id: 1, name: "Ana Cruz", position: "Clerk III", month: 9, date: "October 15" },
  // No usable month/date: never lands in any section.
  { id: 9, name: "Ivan NoDate", position: "Clerk I", month: -1, date: null },
];

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// Only the birthday blocks, from a dashboard that holds the records above.
const birthdayReport = (birthdayExportMonth, extra = {}) =>
  buildOverviewReport(
    {
      allBirthdays: BIRTHDAYS,
      recentBirthdays: [],
      birthdayExportMonth,
      ...extra,
    },
    { now: NOW, sections: ["birthdays"] },
  );

const birthdayTitles = (report) =>
  report.blocks
    .filter((item) => item.kind !== "title" && item.kind !== "heading")
    .map((item) => item.title);

test("the default prints only the current month and the next one", () => {
  const report = birthdayReport(null);

  assert.deepEqual(birthdayTitles(report), [
    "October Birthdays",
    "November Birthdays",
  ]);

  const october = block(report, "table", "October Birthdays");
  assert.equal(october.note, "October 2026");
  // Birthday lists print with the same grid style as the employee tables.
  assert.equal(october.bordered, true);
  // Day ascending — and one row per person even when the source repeats them.
  // The second column is the place of assignment; the fixture has none, so
  // the report prints its missing-value label.
  assert.deepEqual(october.rows, [
    ["Bea Dizon", "Not Specified", "October 3"],
    ["Ana Cruz", "Not Specified", "October 15"],
    ["Carlo Reyes", "Not Specified", "October 28"],
  ]);

  assert.deepEqual(block(report, "table", "November Birthdays").rows, [
    ["Deo Lim", "Not Specified", "November 12"],
  ]);
});

test("All prints every month, January through December in calendar order", () => {
  const report = birthdayReport("all");

  assert.deepEqual(
    birthdayTitles(report),
    MONTH_NAMES.map((month) => `${month} Birthdays`),
  );

  // Past months stay in, and the current month does not reorder them.
  assert.deepEqual(block(report, "table", "January Birthdays").rows, [
    ["Ella Santos", "Not Specified", "January 5"],
  ]);
  assert.deepEqual(
    block(report, "table", "March Birthdays").rows.map((row) => row[2]),
    ["March 3", "March 12"],
  );

  // An empty month prints its own section with no records at all.
  const february = block(report, "table", "February Birthdays");
  assert.deepEqual(february.rows, []);
  assert.equal(february.emptyText, "No birthdays in this month.");

  // An unusable date never lands in any section.
  assert.ok(
    report.blocks
      .flatMap((item) => item.rows || [])
      .every((row) => row[0] !== "Ivan NoDate"),
    "an invalid birth date never lands in a section",
  );
});

test("a specific month prints only that month", () => {
  // Selecting a month prints that month alone — never the next one.
  assert.deepEqual(birthdayTitles(birthdayReport(2)), ["March Birthdays"]);
  assert.deepEqual(birthdayTitles(birthdayReport(10)), ["November Birthdays"]);
  assert.deepEqual(birthdayTitles(birthdayReport(11)), ["December Birthdays"]);

  const march = birthdayReport(2);
  assert.deepEqual(block(march, "table", "March Birthdays").note, "March 2026");
  assert.deepEqual(block(march, "table", "April Birthdays"), undefined,
    "selecting March must not print April");
});

test("the PDF prints no Recent Birthdays section in any mode", () => {
  const recent = [
    { id: 8, name: "Hal Reyes", position: "Driver", month: 11, date: "December 28" },
  ];

  // The month picker, All, a specific month and the default all drop the
  // recent list together with the mode they belong to.
  for (const month of [null, "all", 2, 11]) {
    const report = birthdayReport(month, { recentBirthdays: recent });
    const titles = birthdayTitles(report);

    assert.ok(
      !titles.includes("Recent Birthdays"),
      `${String(month)} must not print Recent Birthdays`,
    );
  }
});

test("the downloaded PDF carries the month sections the preview shows", async () => {
  const blob = await exportOverviewPDF(
    {
      allBirthdays: BIRTHDAYS,
      recentBirthdays: [],
      birthdayExportMonth: "all",
    },
    {
      save: false,
      now: NOW,
      templateBytes: TEMPLATE_BYTES,
      sections: ["birthdays"],
    },
  );

  const { text } = await documentText(blob);

  for (const heading of [
    "JANUARY BIRTHDAYS",
    "MARCH BIRTHDAYS",
    "DECEMBER BIRTHDAYS",
  ]) {
    assert.ok(text.includes(heading), `${heading} must be printed`);
  }
  assert.ok(text.includes("Fern Cruz"));
  assert.ok(!text.includes("Ivan NoDate"));
});

test("the default adds current month and upcoming birthday headings", () => {
  const report = birthdayReport(null);

  assert.deepEqual(birthdayTitles(report), [
    "October Birthdays",
    "November Birthdays",
  ]);

  // Current month heading (plain) before October; upcoming heading (band)
  // before November.
  assert.deepEqual(
    report.blocks.map((item) => [item.kind, item.title || item.text || null]),
    [
      ["title", "HUMAN RESOURCE OVERVIEW"],
      ["heading", "Current Month"],
      ["table", "October Birthdays"],
      ["heading", "Upcoming Birthday"],
      ["table", "November Birthdays"],
    ],
  );

  // Current month heading is plain text; upcoming keeps its band.
  const currentHeading = report.blocks.find(
    (item) => item.kind === "heading" && item.text === "Current Month",
  );
  const upcomingHeading = report.blocks.find(
    (item) => item.kind === "heading" && item.text === "Upcoming Birthday",
  );
  assert.equal(currentHeading.section, true, "current month heading keeps its band");
  assert.equal(upcomingHeading.section, true, "upcoming heading keeps its band");
});

test("the current month heading appears wherever that month is shown", () => {
  // All mode marks the current month among January-December.
  const all = birthdayReport("all");
  const allHeadings = all.blocks
    .filter((item) => item.kind === "heading")
    .map((item) => item.text);
  assert.deepEqual(allHeadings, ["Current Month"]);

  // A specific month equal to the current month carries the heading.
  assert.ok(
    birthdayReport(9).blocks.some(
      (item) => item.kind === "heading" && item.text === "Current Month",
    ),
  );

  // A specific month that is not the current month carries none.
  assert.ok(
    !birthdayReport(2).blocks.some(
      (item) => item.kind === "heading" && item.text === "Current Month",
    ),
  );
});

test("All and a specific month selection carry no upcoming birthday heading", () => {
  for (const month of ["all", 2, 11]) {
    const report = birthdayReport(month);
    assert.ok(
      report.blocks.every(
        (item) =>
          !(item.kind === "heading" && item.text === "Upcoming Birthday"),
      ),
      `${String(month)} must not print an upcoming birthday heading`,
    );
  }
});

test("the downloaded PDF prints the current month and upcoming headings", async () => {
  const blob = await exportOverviewPDF(
    {
      allBirthdays: BIRTHDAYS,
      recentBirthdays: [],
      birthdayExportMonth: null,
    },
    {
      save: false,
      now: NOW,
      templateBytes: TEMPLATE_BYTES,
      sections: ["birthdays"],
    },
  );

  const { text } = await documentText(blob);
  assert.ok(text.includes("CURRENT MONTH"), "the current month heading must be printed");
  assert.ok(text.includes("UPCOMING BIRTHDAY"), "the upcoming heading must be printed");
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
  // The default still lays out its two month sections — with nothing in them.
  assert.deepEqual(
    report.blocks
      .filter((item) => item.kind === "table" && item.title?.endsWith(" Birthdays"))
      .map((item) => item.title),
    ["October Birthdays", "November Birthdays"],
  );
  assert.equal(
    block(report, "table", "October Birthdays").emptyText,
    "No birthdays in this month.",
  );
  assert.equal(block(report, "table", "November Birthdays").rows.length, 0);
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
    "OCTOBER BIRTHDAYS",
    "PERMANENT EMPLOYEE POPULATION",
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
  assert.ok(text.includes("No birthdays in this month."));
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

test("the checklist is a tree of the dashboard's own categories", () => {
  // Every top-level category the report supports, in print order.
  assert.deepEqual(
    OVERVIEW_SECTIONS.map((item) => item.label),
    [
      "Employee Summary Statistics",
      "Employee Status",
      "Recent Promotions",
      "Upcoming Birthdays",
      "Permanent Employee Population by Sex",
      "Contract of Service / Job Order Employees",
      "Vacant Positions",
      "Retirement Monitoring",
    ],
  );

  // The expandable categories reveal the detail options their data supports.
  assert.deepEqual(
    sectionFor("summary").children.map((child) => child.label),
    [
      "Summary statistic cards",
      "Employee names by employment category",
      "Permanent employee list",
      "Contract of Service employee list",
      "Job Order employee list",
    ],
  );
  assert.deepEqual(
    sectionFor("status").children.map((child) => child.label),
    [
      "Employee status chart",
      "Employee names by status",
      "Permanent employee names",
      "COS employee names",
      "JO employee names",
    ],
  );
  assert.deepEqual(
    sectionFor("cosJo").children.map((child) => child.label),
    [
      "COS / JO population chart",
      "COS / JO summary",
      "COS employee details",
      "JO employee details",
      "Employee name lists by type",
    ],
  );
  assert.deepEqual(
    sectionFor("vacancies").children.map((child) => child.label),
    [
      "Total vacant positions statistic",
      "Position titles",
      "Plantilla / item numbers",
      "Salary grades",
      "Office / place of assignment",
    ],
  );

  // Unique keys, and Select All covers every one of them.
  assert.equal(
    new Set(OVERVIEW_SECTION_KEYS).size,
    OVERVIEW_SECTION_KEYS.length,
  );
  assert.ok(
    OVERVIEW_SECTIONS.every((section) =>
      section.children
        ? section.children.every((child) =>
            OVERVIEW_SECTION_KEYS.includes(child.key),
          )
        : OVERVIEW_SECTION_KEYS.includes(section.key),
    ),
  );

  // A new export starts with every category and every nested detail on.
  assert.deepEqual(DEFAULT_OVERVIEW_SECTIONS, OVERVIEW_SECTION_KEYS);
});

test("a section checkbox is all, some or none of its nested options", () => {
  const summary = sectionFor("summary");

  // Every child is on in a new export, so the category reads as fully checked.
  assert.equal(sectionSelectionState(summary, DEFAULT_OVERVIEW_SECTIONS), "all");

  // Unticking one nested option drops the parent to the indeterminate state.
  const some = toggleOptionSelection("summary.cards", DEFAULT_OVERVIEW_SECTIONS);
  assert.equal(sectionSelectionState(summary, some), "some");
  assert.ok(!some.includes("summary.cards"));
  assert.ok(some.includes("summary.names"));

  // Clicking the parent while partial selects every child again.
  const all = toggleSectionSelection(summary, some);
  assert.equal(sectionSelectionState(summary, all), "all");
  assert.ok(
    summary.children.every((child) => all.includes(child.key)),
    "selecting the parent selects every child",
  );
  assert.deepEqual(all, DEFAULT_OVERVIEW_SECTIONS);
  assert.ok(all.includes("status.chart"), "other categories are untouched");

  // Clicking it when full clears every child.
  const cleared = toggleSectionSelection(summary, all);
  assert.equal(sectionSelectionState(summary, cleared), "none");
  assert.ok(
    summary.children.every((child) => !cleared.includes(child.key)),
    "clearing the parent clears every child",
  );
  assert.ok(cleared.includes("status.chart"));

  // A category without children is a single option.
  const birthdays = sectionFor("birthdays");
  const without = toggleSectionSelection(birthdays, cleared);
  assert.equal(sectionSelectionState(birthdays, without), "none");
  assert.deepEqual(toggleSectionSelection(birthdays, without), cleared);
});

test("every top-level category still prints its original report", () => {
  // A bare parent key stands for the children the full report prints, so
  // older callers (and the default) keep the exact same PDF.
  const titlesFor = (sections) =>
    buildOverviewReport(STATE, { now: NOW, sections })
      .blocks.slice(1)
      .map((item) => item.title || item.kind);

  assert.deepEqual(titlesFor(["summary"]), ["stats"]);
  assert.deepEqual(titlesFor(["status"]), ["Employee Status"]);
  assert.deepEqual(titlesFor(["promotions"]), ["Recent Promotions"]);
  assert.deepEqual(titlesFor(["birthdays"]), [
    "heading",
    "October Birthdays",
    "heading",
    "November Birthdays",
  ]);
  assert.deepEqual(titlesFor(["population"]), [
    "Permanent Employee Population",
  ]);
  assert.deepEqual(titlesFor(["cosJo"]), [
    "Contract of Service / Job Order Population",
    "Contract of Service / Job Order Summary",
  ]);
  assert.deepEqual(titlesFor(["retirement"]), ["Retirement Monitoring"]);

  // The vacancy category is details only — its count already sits in the
  // summary cards, so a bare key adds nothing.
  assert.deepEqual(titlesFor(["vacancies"]), []);

  // The stat cards keep their totals, whatever the detail options are.
  const summary = buildOverviewReport(STATE, {
    now: NOW,
    sections: ["summary.cards", "summary.names"],
  });
  assert.deepEqual(
    summary.blocks[1].items.map((item) => [item.label, item.value]),
    [
      ["Total Official Employees", 48],
      ["Permanent Employees", 40],
      ["Contract of Service / Job Order Employees", 8],
      ["Vacant Plantilla Positions", 5],
      ["Promotions This Year", 3],
    ],
  );

  // Every detail option maps to a block, in the checklist's order.
  assert.deepEqual(
    titlesFor([
      "summary.cards",
      "summary.names",
      "summary.permanent",
      "summary.cos",
      "summary.jo",
    ]),
    [
      "stats",
      "Employee Names by Employment Category",
      "Permanent Employees",
      "Contract of Service Employees",
      "Job Order Employees",
    ],
  );
});

test("a new export starts with every option selected", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    sections: DEFAULT_OVERVIEW_SECTIONS,
  });
  const titles = report.blocks.map((item) => item.title).filter(Boolean);

  // Every category's own block, and every nested detail block, is printed.
  for (const title of [
    "Employee Status",
    "Recent Promotions",
    "October Birthdays",
    "Permanent Employee Population",
    "Contract of Service / Job Order Population",
    "Contract of Service / Job Order Summary",
    "Retirement Monitoring",
    "Employee Names by Employment Category",
    "Employee Names by Status",
    "Permanent Employees",
    "Contract of Service Employees",
    "Job Order Employees",
    "COS / JO Employee Names",
    "Vacant Positions",
    "Promotion Summary",
  ]) {
    assert.ok(titles.includes(title), `${title} must print by default`);
  }

  // The default argument and the default list are the same report.
  assert.deepEqual(
    buildOverviewReport(STATE, { now: NOW }).blocks.map(
      (item) => item.title || item.kind,
    ),
    report.blocks.map((item) => item.title || item.kind),
  );
});

test("employee lists group people under the dashboard's own categories", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    sections: [
      "summary.names",
      "summary.permanent",
      "summary.cos",
      "summary.jo",
      "status.names",
    ],
  });

  const named = block(report, "table", "Employee Names by Employment Category");
  // Place of Assignment follows Position, and is never the operating unit.
  assert.deepEqual(named.headers, [
    "Category",
    "Employee",
    "Position",
    "Place of Assignment",
  ]);
  // Every employee roster table prints with the black cell grid; lists that
  // are not employee rosters keep the report's previous table styling.
  assert.equal(named.bordered, true);
  assert.equal(
    block(
      buildOverviewReport(STATE, { now: NOW, sections: ["promotions.names"] }),
      "table",
      "Recent Promotions",
    ).bordered,
    undefined,
  );
  assert.deepEqual(named.rows, [
    ["Permanent", "Juan Dela Cruz", "Administrative Officer I", "Regional Office"],
    ["Permanent", "Maria Santos", "Clerk III", "LTO Benguet District Office"],
    // No place on record: the system's own missing-value label.
    ["Casual", "Ana Cruz", "Clerk II", "Not Specified"],
    // A contract worker's engagement type is their category — it is never
    // presented as an employment status.
    ["Contract of Service", "Pedro Reyes", "Driver", "Not Specified"],
    ["Job Order", "Rosa Lim", "Utility", "Not Specified"],
    // The plantilla item's own place stands in when the employee record has
    // none; an official with no status is the chart's own "Unspecified".
    ["Unspecified", "Nora Aide", "Utility Worker", "LTO Abra District Office"],
  ]);

  // The contract list's duplicate row is listed once.
  assert.equal(named.rows.filter((row) => row[1] === "Pedro Reyes").length, 1);

  const permanent = block(report, "table", "Permanent Employees");
  assert.deepEqual(permanent.rows, [
    ["Juan Dela Cruz", "Administrative Officer I", "OSEC-DOTrB-123-456-2024"],
    ["Maria Santos", "Clerk III", "OSEC-DOTrB-124-457-2024"],
  ]);
  assert.equal(permanent.note, "2 employees");

  const cos = block(report, "table", "Contract of Service Employees");
  assert.deepEqual(cos.rows, [["Pedro Reyes", "Driver"]]);

  const jo = block(report, "table", "Job Order Employees");
  assert.deepEqual(jo.rows, [["Rosa Lim", "Utility"]]);

  const byStatus = block(report, "table", "Employee Names by Status");
  assert.deepEqual(byStatus.headers, ["Status", "Employee"]);
  assert.deepEqual(byStatus.rows.slice(0, 2), [
    ["Permanent", "Juan Dela Cruz"],
    ["Permanent", "Maria Santos"],
  ]);
  assert.ok(
    byStatus.rows.every(([status]) =>
      ["Permanent", "Casual", "Contract of Service", "Job Order", "Unspecified"].includes(status),
    ),
  );
});

test("promotion options choose the table's columns", () => {
  const namesOnly = block(
    buildOverviewReport(STATE, { now: NOW, sections: ["promotions.names"] }),
    "table",
    "Recent Promotions",
  );
  assert.deepEqual(namesOnly.headers, ["Employee"]);
  assert.deepEqual(namesOnly.rows[0], ["Juan Dela Cruz"]);

  const namesAndDates = block(
    buildOverviewReport(STATE, {
      now: NOW,
      sections: ["promotions.names", "promotions.dates"],
    }),
    "table",
    "Recent Promotions",
  );
  assert.deepEqual(namesAndDates.headers, ["Employee", "Date"]);
  assert.deepEqual(namesAndDates.rows[0], ["Juan Dela Cruz", "2026-03-04"]);

  // The statistic on its own — its count, without the list.
  const totalOnly = buildOverviewReport(STATE, {
    now: NOW,
    sections: ["promotions.total"],
  });
  assert.deepEqual(
    totalOnly.blocks.slice(1).map((item) => item.title || item.kind),
    ["Promotion Summary"],
  );
  assert.deepEqual(
    block(totalOnly, "stats", "Promotion Summary").items.map((item) => [
      item.label,
      item.value,
    ]),
    [["Promotions This Year", 3]],
  );

  // No column picked means no table at all.
  assert.equal(
    block(
      buildOverviewReport(STATE, { now: NOW, sections: [] }),
      "table",
      "Recent Promotions",
    ),
    undefined,
  );
});

test("vacancy options build the table from the plantilla items", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    sections: [
      "vacancies.total",
      "vacancies.titles",
      "vacancies.plantilla",
      "vacancies.salary",
      "vacancies.office",
    ],
  });

  assert.deepEqual(
    block(report, "stats", "Vacant Positions").items.map((item) => [
      item.label,
      item.value,
    ]),
    [["Total Vacant Positions", 5]],
  );

  assert.deepEqual(
    block(report, "table", "Vacant Positions").headers,
    [
      "Position Title",
      "Plantilla Item Number",
      "Salary Grade",
      "Office / Place of Assignment",
    ],
  );
  // The vacancy list prints with the same grid style as the employee tables.
  assert.equal(block(report, "table", "Vacant Positions").bordered, true);
  assert.deepEqual(block(report, "table", "Vacant Positions").rows[0], [
    "Administrative Officer II",
    "OSEC-DOTrB-123-456-2024",
    "15",
    "LTO ABRA DISTRICT OFFICE",
  ]);
  assert.equal(
    block(report, "table", "Vacant Positions").rows[1][3],
    "REGIONAL OFFICE",
    "the place of assignment wins over the operating unit",
  );
  assert.equal(
    block(report, "table", "Vacant Positions").rows[2][3],
    "—",
    "an item without a place never shows its operating unit",
  );
  assert.equal(
    vacancyCode(STATE.vacantPositions[1]),
    "OSEC-DOTrB-321-654-2024",
  );

  // Only the picked columns print.
  const titlesOnly = block(
    buildOverviewReport(STATE, {
      now: NOW,
      sections: ["vacancies.titles"],
    }),
    "table",
    "Vacant Positions",
  );
  assert.deepEqual(titlesOnly.headers, ["Position Title"]);
  assert.deepEqual(titlesOnly.rows[0], ["Administrative Officer II"]);
});

test("COS and JO details stay separate and are never duplicated", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    sections: ["cosJo.cos", "cosJo.jo", "cosJo.names"],
  });

  const cos = block(report, "table", "Contract of Service Employees");
  assert.deepEqual(cos.headers, [
    "Employee",
    "Position",
    "Date Hired",
    "Separation Date",
  ]);
  assert.deepEqual(cos.rows, [
    ["Pedro Reyes", "Driver", "January 5, 2024", "December 31, 2024"],
  ]);

  const jo = block(report, "table", "Job Order Employees");
  assert.deepEqual(jo.rows, [
    ["Rosa Lim", "Utility", "February 1, 2024", "—"],
  ]);

  const names = block(report, "table", "COS / JO Employee Names");
  assert.deepEqual(names.rows, [
    ["Contract of Service", "Pedro Reyes"],
    ["Job Order", "Rosa Lim"],
  ]);
});

test("a selection keeps the dashboard's order and drops the rest cleanly", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    // Picked out of order on purpose.
    sections: ["retirement", "status", "summary"],
  });

  assert.deepEqual(
    report.blocks.map((item) => item.title || item.kind),
    ["title", "stats", "Employee Status", "Retirement Monitoring"],
  );

  // The headline, its generated date and every section's content are intact.
  assert.equal(report.blocks[0].note, "Generated: October 23, 2026 at 2:05 PM");
  assert.equal(block(report, "doughnut", "Employee Status").slices.length, 3);
  assert.equal(block(report, "table", "Retirement Monitoring").rows.length, 2);

  // No leftover filter marker travels into the renderer.
  assert.equal(report.blocks.some((item) => "when" in item || "section" in item), false);
});

test("the PDF prints only the selected sections, header and pages intact", async () => {
  // The example: summary statistics and employee status alone.
  const blob = await exportOverviewPDF(STATE, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
    sections: ["summary", "status"],
  });

  const { doc, text } = await documentText(blob);

  assert.equal(doc.getPageCount(), 1, "the two sections fit one page");
  assert.ok(text.includes("HUMAN RESOURCE OVERVIEW"), "the report title stays");
  assert.ok(text.includes("Generated: October 23, 2026"), "the date stays");
  assert.ok(text.includes("EMPLOYEE STATUS"));
  assert.ok(text.includes("62.5"), "the kept section keeps its shares");
  assert.ok(text.includes("Page 1 of 1"));

  // Every other section's heading, chart and rows are gone.
  for (const heading of [
    "RECENT PROMOTIONS",
    "OCTOBER BIRTHDAYS",
    "PERMANENT EMPLOYEE POPULATION",
    "CONTRACT OF SERVICE / JOB ORDER POPULATION",
    "CONTRACT OF SERVICE / JOB ORDER SUMMARY",
    "RETIREMENT MONITORING",
  ]) {
    assert.ok(!text.includes(heading), `${heading} must not be printed`);
  }
  assert.ok(!text.includes("Juan Dela Cruz"), "deselected lists take their rows");
  assert.ok(!text.includes("Ana Cruz"));
  assert.ok(!text.includes("Pedro Reyes"));
  assert.ok(!text.includes("Turns 65 on January 5, 2028"));
});

test("a long selected list still paginates with the letterhead", async () => {
  const rows = Array.from({ length: 90 }, (_, index) => ({
    id: index + 1,
    name: `Employee Number ${index + 1}`,
    position: "Clerk III",
    date: "2026-03-04",
  }));

  const blob = await exportOverviewPDF(
    { ...STATE, recentPromotions: rows },
    {
      save: false,
      now: NOW,
      templateBytes: TEMPLATE_BYTES,
      sections: ["promotions"],
    },
  );

  const { doc, text } = await documentText(blob);

  assert.ok(doc.getPageCount() > 1, "the list runs onto more pages");
  assert.ok(text.includes("Page 1 of"), "pages are renumbered");
  assert.ok(
    text.includes(`Page ${doc.getPageCount()} of ${doc.getPageCount()}`),
    "the last page is numbered",
  );
  assert.ok(!text.includes("RETIREMENT MONITORING"));
});

test("deselecting everything still prints the report's header", async () => {
  const report = buildOverviewReport(STATE, { now: NOW, sections: [] });
  assert.deepEqual(report.blocks.map((item) => item.kind), ["title"]);

  const blob = await exportOverviewPDF(STATE, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
    sections: [],
  });

  const { doc, text } = await documentText(blob);

  assert.equal(doc.getPageCount(), 1);
  assert.ok(text.includes("HUMAN RESOURCE OVERVIEW"));
  assert.ok(text.includes("Page 1 of 1"));
});

test("the PDF prints only the detail lists that are checked", async () => {
  const blob = await exportOverviewPDF(STATE, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
    sections: ["summary.cards", "summary.permanent"],
  });

  const { doc, text } = await documentText(blob);

  assert.equal(doc.getPageCount(), 1);
  assert.ok(text.includes("PERMANENT EMPLOYEES"), "the picked list prints");
  assert.ok(text.includes("Juan Dela Cruz"));
  assert.ok(text.includes("Maria Santos"));
  // The plantilla column wraps its long code over two cell lines.
  assert.ok(text.includes("OSEC-DOTrB-123"));
  assert.ok(text.includes("2 employees"), "the list reports its own count");
  assert.ok(text.includes("48"), "the summary cards stay with it");

  // Everyone the list excludes, and every section that is off, is gone.
  assert.ok(!text.includes("Ana Cruz"), "a Casual employee is not permanent");
  assert.ok(!text.includes("Pedro Reyes"));
  assert.ok(!text.includes("EMPLOYEE STATUS"));
  assert.ok(!text.includes("RECENT PROMOTIONS"));
  assert.ok(!text.includes("RETIREMENT MONITORING"));
  assert.ok(!text.includes("Employee Names by Employment Category"));
  assert.ok(text.includes("Page 1 of 1"));
});

test("the vacancy and promotion detail tables print their picked columns", async () => {
  const blob = await exportOverviewPDF(STATE, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
    sections: [
      "promotions.names",
      "promotions.dates",
      "vacancies.titles",
      "vacancies.salary",
    ],
  });

  const { text } = await documentText(blob);

  assert.ok(text.includes("RECENT PROMOTIONS"));
  assert.ok(text.includes("2026-03-04"), "the promotion date prints");
  assert.ok(!text.includes("Clerk III"), "the promotion position column is off");

  assert.ok(text.includes("VACANT POSITIONS"));
  assert.ok(text.includes("Administrative Officer II"));
  assert.ok(text.includes("Salary Grade"), "the salary grade column prints");
  assert.ok(text.includes("15"), "the salary grade value prints");
  assert.ok(!text.includes("OSEC-DOTrB-123-456-2024"), "the plantilla column is off");
  assert.ok(!text.includes("LTO ABRA DISTRICT OFFICE"), "the office column is off");
});

test("the vacancy PDF prints the plantilla's place of assignment", async () => {
  const blob = await exportOverviewPDF(STATE, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
    sections: ["vacancies.titles", "vacancies.office"],
  });

  const { text } = await documentText(blob);

  // The place_assignment row the plantilla belongs to — a district office or
  // a regional office — never the operating unit.
  assert.ok(text.includes("LTO ABRA DISTRICT OFFICE"));
  assert.ok(text.includes("REGIONAL OFFICE"));
  assert.ok(!text.includes("Land Transportation Office"));
  assert.ok(!text.includes("General Administrative Support Services"));
});

test("a long place of assignment wraps instead of being cut off", async () => {
  const longPlace = "LTO ABRA DISTRICT OFFICE BANGUED EXTENSION OFFICE";

  const blob = await exportOverviewPDF(
    {
      ...STATE,
      vacantPositions: [
        { ...STATE.vacantPositions[0], plantilla_place_name: longPlace },
      ],
    },
    {
      save: false,
      now: NOW,
      templateBytes: TEMPLATE_BYTES,
      sections: ["vacancies.titles", "vacancies.office"],
    },
  );

  const { text } = await documentText(blob);

  // Split over cell lines, so every word must still be printed.
  for (const word of longPlace.split(" ")) {
    assert.ok(text.includes(word), `${word} must be printed`);
  }
});

test("a long employee list paginates with the letterhead and page numbers", async () => {
  const many = Array.from({ length: 120 }, (_, index) => ({
    employee_id: `E-${index + 1}`,
    full_name: `Employee ${String(index + 1).padStart(3, "0")}`,
    position_title: "Clerk III",
    plantilla_item_no: `ITEM-${index + 1}`,
    employment_status_name: "Permanent",
  }));

  const blob = await exportOverviewPDF(
    { ...STATE, officialEmployees: many },
    {
      save: false,
      now: NOW,
      templateBytes: TEMPLATE_BYTES,
      sections: ["summary.permanent"],
    },
  );

  const { doc, text } = await documentText(blob);

  assert.ok(doc.getPageCount() > 1, "the roster runs onto more pages");
  assert.ok(text.includes("Employee 001"));
  assert.ok(text.includes("Employee 120"), "the last employee still prints");
  assert.ok(
    text.includes(`Page ${doc.getPageCount()} of ${doc.getPageCount()}`),
    "the pages are renumbered",
  );

  // Every page keeps the letterhead's four logos.
  for (let index = 0; index < doc.getPageCount(); index += 1) {
    const resources = doc.getPage(index).node.Resources();
    const xobjects = resources && resources.lookup(PDFName.of("XObject"));
    assert.equal(
      xobjects instanceof PDFDict ? xobjects.keys().length : 0,
      4,
      `page ${index + 1} keeps the letterhead`,
    );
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
