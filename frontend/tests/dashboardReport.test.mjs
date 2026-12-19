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
import { summarizePlantillaItems } from "../src/utils/organizationalUnits.js";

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
      salary_grade: "11",
      plantilla_item_no: "OSEC-DOTrB-123-456-2024",
      employment_status_name: "Permanent",
      place_name: "Regional Office",
    },
    {
      employee_id: "E-2",
      full_name: "Maria Santos",
      position_title: "Clerk III",
      salary_grade: 6,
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
    (item) =>
      (!kind || item.kind === kind) && (!title || item.title === title),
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

  assert.equal(report.title, "HUMAN RESOURCE DASHBOARD");

  // The headline first — the letterhead above it carries the agency.
  assert.deepEqual(report.blocks[0], {
    kind: "title",
    text: "HUMAN RESOURCE DASHBOARD",
    note: "Generated: October 23, 2026 at 2:05 PM",
  });

  const cards = report.blocks[1];
  assert.equal(cards.kind, "stats");
  assert.deepEqual(
    cards.items.map((item) => [item.label, item.value]),
    [
      ["Total Official Employees", 48],
      ["Plantilla Employees", 40],
      ["Contract of Service/Job Order Employees", 8],
      ["Vacant Plantilla Positions", 5],
      ["Promotions This Year", 3],
    ],
  );

  // The summary blocks, in the order the dashboard reads. (The default now
  // also carries the detail lists; their order is asserted separately.)
  const summaryTitles = [
    "Employee Status",
    "Permanent Employee Population",
    "Contract of Service / Job Order Population",
    "Contract of Service / Job Order Summary",
    "Recent Promotions",
    "October Birthdays",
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

test("Official Employee Status paints Unspecified red and Temporary yellow", () => {
  assert.equal(getStatusColor("Unspecified"), "#ef4444");
  assert.equal(getStatusColor("Temporary"), "#eab308");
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
  assert.equal(birthdays.note, undefined, "no month-year subheading");
  assert.deepEqual(birthdays.rows[0], ["October 15", "Ana Cruz", "Not Specified"]);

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
  assert.equal(october.note, undefined);
  // Birthday lists print with the same grid style as the employee tables.
  assert.equal(october.bordered, true);
  // Day ascending — and one row per person even when the source repeats them.
  // The second column is the place of assignment; the fixture has none, so
  // the report prints its missing-value label.
  assert.deepEqual(october.rows, [
    ["October 3", "Bea Dizon", "Not Specified"],
    ["October 15", "Ana Cruz", "Not Specified"],
    ["October 28", "Carlo Reyes", "Not Specified"],
  ]);

  assert.deepEqual(block(report, "table", "November Birthdays").rows, [
    ["November 12", "Deo Lim", "Not Specified"],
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
    ["January 5", "Ella Santos", "Not Specified"],
  ]);
  assert.deepEqual(
    block(report, "table", "March Birthdays").rows.map((row) => row[0]),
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
  assert.equal(block(march, "table", "March Birthdays").note, undefined);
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

test("the default adds the current month heading only", () => {
  const report = birthdayReport(null);

  assert.deepEqual(birthdayTitles(report), [
    "October Birthdays",
    "November Birthdays",
  ]);

  assert.deepEqual(
    report.blocks.map((item) => [item.kind, item.title || item.text || null]),
    [
      ["title", "HUMAN RESOURCE DASHBOARD"],
      ["heading", "Current Month"],
      ["table", "October Birthdays"],
      ["table", "November Birthdays"],
    ],
  );

  const currentHeading = report.blocks.find(
    (item) => item.kind === "heading" && item.text === "Current Month",
  );
  assert.equal(currentHeading.section, true, "current month heading keeps its band");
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

test("the downloaded PDF prints the current month heading only", async () => {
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
  assert.ok(!text.includes("UPCOMING BIRTHDAY"), "upcoming heading must not be printed");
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
    "HUMAN RESOURCE DASHBOARD",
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

  // The footer carries the agency contact block only — no page stamp.
  assert.ok(!/Page \d+ of \d+/.test(text), "the export prints no page numbers");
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
      "Organizational Overview",
      "Employee Status",
      "Permanent Employee Population by Sex",
      "Contract of Service / Job Order Employees",
      "Vacant Positions",
      "Recent Promotions",
      "Birthday Celebrants",
      "Retirement Monitoring",
    ],
  );

  // The expandable categories reveal the detail options their data supports.
  assert.deepEqual(
    sectionFor("summary").children.map((child) => child.label),
    [
      "Summary statistic cards",
      "Plantilla Employee List",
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

test("the PDF prints sections in the export panel's HR reporting order", () => {
  const report = buildOverviewReport(
    {
      ...STATE,
      organizational: ORG_VIEW,
      levelUnitCode: "LTO",
    },
    {
      now: NOW,
      sections: [
        "summary.cards",
        "organizational",
        "status.chart",
        "population",
        "cosJo.population",
        "cosJo.summary",
        "vacancies.total",
        "promotions.total",
        "promotions.names",
        "birthdays",
        "retirement",
      ],
    },
  );

  assert.deepEqual(
    report.blocks
      .map((item) => item.title || item.text || item.kind)
      .filter((name) => name !== "stats"),
    [
      "HUMAN RESOURCE DASHBOARD",
      "Organizational Overview",
      "Plantilla Item Counts",
      "Organizational Units List",
      "Breakdown by Position Level",
      "Distribution by Position Level",
      "Plantilla Items (LTO)",
      "Employee Status",
      "Permanent Employee Population",
      "Contract of Service / Job Order Population",
      "Contract of Service / Job Order Summary",
      "Vacant Positions",
      "Promotion Summary",
      "Recent Promotions",
      "Current Month",
      "October Birthdays",
      "November Birthdays",
      "Retirement Monitoring",
    ],
  );
});

test("a section checkbox is all, some or none of its nested options", () => {
  const summary = sectionFor("summary");

  // Every child is on in a new export, so the category reads as fully checked.
  assert.equal(sectionSelectionState(summary, DEFAULT_OVERVIEW_SECTIONS), "all");

  // Unticking one nested option drops the parent to the indeterminate state.
  const some = toggleOptionSelection("summary.cards", DEFAULT_OVERVIEW_SECTIONS);
  assert.equal(sectionSelectionState(summary, some), "some");
  assert.ok(!some.includes("summary.cards"));
  assert.ok(some.includes("summary.permanent"));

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
    sections: ["summary.cards"],
  });
  assert.deepEqual(
    summary.blocks[1].items.map((item) => [item.label, item.value]),
    [
      ["Total Official Employees", 48],
      ["Plantilla Employees", 40],
      ["Contract of Service/Job Order Employees", 8],
      ["Vacant Plantilla Positions", 5],
      ["Promotions This Year", 3],
    ],
  );

  // Every detail option maps to a block, in the checklist's order.
  assert.deepEqual(
    titlesFor([
      "summary.cards",
      "summary.permanent",
      "summary.cos",
      "summary.jo",
    ]),
    [
      "stats",
      "Plantilla Employees",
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
    "Employee Names by Status",
    "Plantilla Employees",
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

test("the Plantilla Employee List prints every official with the roster's own fields", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    sections: ["summary.permanent"],
  });
  const list = block(report, "table", "Plantilla Employees");

  assert.equal(list.note, "4 employees");
  assert.equal(list.cellSize, 7, "only this table uses the smaller cell font");
  assert.deepEqual(list.colWeights, [4, 18, 18, 20, 7, 22, 11]);
  assert.deepEqual(list.headers, [
    "#",
    "Employee Name",
    "Plantilla Item No.",
    "Position Title",
    "Salary Grade",
    "Place of Assignment",
    "Status",
  ]);
  assert.deepEqual(list.rows, [
    ["1", "Juan Dela Cruz", "OSEC-DOTrB-123-456-2024", "Administrative Officer I", "11", "Regional Office", "Permanent"],
    ["2", "Maria Santos", "OSEC-DOTrB-124-457-2024", "Clerk III", 6, "LTO Benguet District Office", "Permanent"],
    ["3", "Ana Cruz", "OSEC-DOTrB-125-458-2024", "Clerk II", "—", "Not Specified", "Casual"],
    ["4", "Nora Aide", "OSEC-DOTrB-126-459-2024", "Utility Worker", "—", "LTO Abra District Office", "Unspecified"],
  ]);
  // The roster keeps the grid style; a non-roster table does not.
  assert.equal(list.bordered, true);
  assert.equal(
    block(
      buildOverviewReport(STATE, { now: NOW, sections: ["promotions.names"] }),
      "table",
      "Recent Promotions",
    ).bordered,
    undefined,
  );
  assert.equal(
    block(buildOverviewReport(STATE, { now: NOW, sections: ["summary.names"] }), "table"),
    undefined,
    "the removed category has no block",
  );
});

test("the Plantilla table headers wrap at word boundaries", async () => {
  const blob = await exportOverviewPDF(STATE, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
    sections: ["summary.permanent"],
  });
  const { text } = await documentText(blob);

  for (const word of [
    "Plantilla",
    "Position",
    "Title",
    "Assignment",
    "Status",
    "Unspecified",
  ]) {
    assert.ok(text.includes(word), `${word} must print whole`);
  }
  // The item number breaks at its own separators, never letter by letter.
  for (const part of ["OSEC-", "DOTrB-", "123-", "456-", "2024"]) {
    assert.ok(text.includes(part), `${part} must print whole`);
  }
});

test("long places of assignment wrap between words in the Plantilla list", async () => {
  const place = "Cordillera Administrative Region (DOTr - CAR)";
  const blob = await exportOverviewPDF(
    {
      ...STATE,
      officialEmployees: [
        {
          employee_id: "E-LONG",
          full_name: "Juan Dela Cruz",
          position_title: "Administrative Officer I",
          salary_grade: "11",
          plantilla_item_no: "OSEC-DOTrB-123-456-2024",
          employment_status_name: "Permanent",
          place_name: place,
        },
      ],
    },
    {
      save: false,
      now: NOW,
      templateBytes: TEMPLATE_BYTES,
      sections: ["summary.permanent"],
    },
  );
  const { text } = await documentText(blob);

  for (const word of place.split(/\s+/)) {
    assert.ok(text.includes(word), `${word} must print whole`);
  }
  assert.ok(text.includes("Status"));
});

test("employee names by status stay grouped under Employee Status", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    sections: ["status.names"],
  });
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

test("the summary COS and JO lists number their rows before the employee name", () => {
  const report = buildOverviewReport(STATE, {
    now: NOW,
    sections: ["summary.cos", "summary.jo"],
  });

  const cos = block(report, "table", "Contract of Service Employees");
  assert.deepEqual(cos.headers, ["#", "Employee", "Position"]);
  assert.deepEqual(cos.colWeights, [4, 40, 56]);
  assert.deepEqual(cos.rows, [["1", "Pedro Reyes", "Driver"]]);

  const jo = block(report, "table", "Job Order Employees");
  assert.deepEqual(jo.headers, ["#", "Employee", "Position"]);
  assert.deepEqual(jo.colWeights, [4, 40, 56]);
  assert.deepEqual(jo.rows, [["1", "Rosa Lim", "Utility"]]);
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
  assert.ok(text.includes("HUMAN RESOURCE DASHBOARD"), "the report title stays");
  assert.ok(text.includes("Generated: October 23, 2026"), "the date stays");
  assert.ok(text.includes("EMPLOYEE STATUS"));
  assert.ok(text.includes("62.5"), "the kept section keeps its shares");
  assert.ok(!/Page \d+ of \d+/.test(text), "the export prints no page numbers");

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
  assert.ok(!/Page \d+ of \d+/.test(text), "the pages carry no page stamp");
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
  assert.ok(text.includes("HUMAN RESOURCE DASHBOARD"));
  assert.ok(!/Page \d+ of \d+/.test(text));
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
  assert.ok(text.includes("PLANTILLA EMPLOYEES"), "the picked list prints");
  assert.ok(text.includes("Juan Dela Cruz"));
  assert.ok(text.includes("Maria Santos"));
  // The plantilla column wraps its long code over two cell lines.
  assert.ok(text.includes("OSEC-DOTrB-123"));
  assert.ok(text.includes("4 employees"), "the whole official roster prints");
  assert.ok(
    text.includes("Salary") && text.includes("Grade"),
    "the roster's own fields print",
  );
  assert.ok(text.includes("48"), "the summary cards stay with it");

  // Contract workers and every section that is off stay out.
  assert.ok(!text.includes("Pedro Reyes"));
  assert.ok(!text.includes("EMPLOYEE STATUS"));
  assert.ok(!text.includes("RECENT PROMOTIONS"));
  assert.ok(!text.includes("RETIREMENT MONITORING"));
  assert.ok(!text.includes("Employee Names by Employment Category"));
  assert.ok(!/Page \d+ of \d+/.test(text));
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

test("a long employee list paginates with the letterhead", async () => {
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
  assert.ok(!/Page \d+ of \d+/.test(text), "the pages carry no page stamp");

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

// The organizational module's own view — the same unit and summary the
// dashboard renders. Only one row is left after the table's filters.
const ORG_ITEMS = [
  {
    id: 1,
    itemNumber: "OSEC-DOTrB-A-001-2024",
    positionTitle: "Administrative Officer I",
    personnelName: "Ana Cruz",
    levelCode: "A",
    levelName: "Administrative",
    status: "Occupied",
  },
  {
    id: 2,
    itemNumber: "OSEC-DOTrB-K-002-2024",
    positionTitle: "Division Chief",
    personnelName: null,
    levelCode: "K",
    levelName: "Key",
    status: "Vacant",
  },
];
const ORG_UNIT = {
  code: "LTO",
  name: "Land Transportation Office",
  totalPlantillaItems: 5,
  plantillaItems: ORG_ITEMS,
};
const LTO_UNIT = {
  code: "LTO",
  name: ORG_UNIT.name,
  listName: ORG_UNIT.name,
  totalPlantillaItems: ORG_UNIT.totalPlantillaItems,
  summary: summarizePlantillaItems(ORG_UNIT),
  items: ORG_ITEMS,
};
// The module's full unit dataset, not the scrolled sidebar. The combined
// entry is first, as the module builds it.
const ORG_UNITS = [
  {
    code: "ALL",
    name: "All Organizational Units",
    listName: "All Organizational Units Combined",
    totalPlantillaItems: 7,
    isAll: true,
    items: ORG_ITEMS,
    summary: {
      recordCount: 7,
      occupied: 5,
      vacant: 2,
      levels: [
        {
          code: "K",
          name: "Key",
          color: "#2563eb",
          total: 4,
          occupied: 3,
          vacant: 1,
        },
        {
          code: "S",
          name: "Support to Technical",
          color: "#f59e0b",
          total: 3,
          occupied: 2,
          vacant: 1,
        },
      ],
    },
  },
  LTO_UNIT,
  {
    code: "44.0000",
    name: "Cordillera Administrative Region (DOTr - CAR)",
    listName: "Cordillera Administrative Region (DOTr - CAR)",
    totalPlantillaItems: 5,
    items: [ORG_ITEMS[1]],
    summary: {
      recordCount: 5,
      occupied: 3,
      vacant: 2,
      levels: [
        {
          code: "K",
          name: "Key",
          color: "#2563eb",
          total: 5,
          occupied: 3,
          vacant: 2,
        },
      ],
    },
  },
  {
    code: "45.0000",
    name: "Finance Division",
    totalPlantillaItems: 2,
    items: [],
    summary: {
      recordCount: 2,
      occupied: 1,
      vacant: 1,
      levels: [
        {
          code: "S",
          name: "Support to Technical",
          color: "#f59e0b",
          total: 2,
          occupied: 1,
          vacant: 1,
        },
      ],
    },
  },
];
const ORG_VIEW = {
  unit: {
    code: ORG_UNIT.code,
    name: ORG_UNIT.name,
    totalPlantillaItems: ORG_UNIT.totalPlantillaItems,
    recordCount: ORG_ITEMS.length,
  },
  summary: LTO_UNIT.summary,
  items: ORG_ITEMS,
  units: ORG_UNITS,
};

test("the organizational overview prints the selected unit's own figures", () => {
  const report = buildOverviewReport(
    {
      ...STATE,
      periodLabel: "This Year",
      organizational: ORG_VIEW,
      levelUnitCode: "LTO",
    },
    { now: NOW },
  );

  assert.equal(report.blocks[0].note, "Generated: October 23, 2026 at 2:05 PM");
  assert.ok(!report.blocks[0].note.includes("Reporting period"));

  const info = block(report, "fields", "Organizational Overview");
  assert.deepEqual(
    info.fields.map((field) => [field.label, field.value]),
    [
      ["Organizational Unit", "Land Transportation Office"],
      ["Unit Code", "LTO"],
    ],
  );

  const stats = block(report, "stats", "Plantilla Item Counts");
  assert.deepEqual(
    stats.items.map((item) => [item.label, item.value]),
    [
      ["Total Plantilla Items", 5],
      ["Occupied", 1],
      ["Vacant", 1],
    ],
  );

  const units = block(report, "table", "Organizational Units List");
  assert.equal(units.note, "1 organizational unit");
  assert.deepEqual(units.headers, [
    "Organizational Unit Code",
    "Organizational Unit Name",
    "Plantilla Items",
  ]);
  assert.deepEqual(units.rows, [
    ["LTO", "Land Transportation Office", 5],
  ]);
  assert.equal(units.bordered, true, "counts are centered in the grid");

  const levels = block(report, "table", "Breakdown by Position Level");
  assert.deepEqual(levels.rows, [
    ["K", "Key", 1, 0, 1],
    ["A", "Administrative", 1, 1, 0],
    ["", "TOTAL", 2, 1, 1],
  ]);

  const distribution = block(report, "doughnut", "Distribution by Position Level");
  assert.deepEqual(
    distribution.slices.map((slice) => [slice.label, slice.value, slice.percent]),
    [
      ["Key", 0, 0],
      ["Administrative", 1, 50],
      ["Vacant", 1, 50],
    ],
  );
  assert.equal(distribution.totalValue, 2, "the centre keeps the plantilla total");
  const vacantSlice = distribution.slices.at(-1);
  assert.equal(vacantSlice.color, "#DC2626");
  assert.equal(levels.rows.at(-1)[4], vacantSlice.value);

  const plantilla = block(report, "table", "Plantilla Items (LTO)");
  assert.equal(plantilla.note, "2 of 5 plantilla items");
  assert.deepEqual(plantilla.rows, [
    [
      "1",
      "Ana Cruz",
      "OSEC-DOTrB-A-001-2024",
      "Administrative Officer I",
      "Administrative",
      "Occupied",
    ],
    [
      "2",
      "Vacant",
      "OSEC-DOTrB-K-002-2024",
      "Division Chief",
      "Key",
      "Vacant",
    ],
  ]);
});

test("the unit picker switches every organizational block to that unit's data", () => {
  const report = buildOverviewReport(
    { ...STATE, organizational: ORG_VIEW, levelUnitCode: "44.0000" },
    { now: NOW },
  );

  const levels = block(report, "table", "Breakdown by Position Level");
  assert.equal(
    levels.note,
    "Cordillera Administrative Region (DOTr - CAR) · 5 plantilla items",
  );
  assert.deepEqual(levels.rows, [
    ["K", "Key", 5, 3, 2],
    ["", "TOTAL", 5, 3, 2],
  ]);
  const distribution = block(
    report,
    "doughnut",
    "Distribution by Position Level",
  );
  assert.deepEqual(
    distribution.slices.map((slice) => [slice.label, slice.value, slice.percent]),
    [
      ["Key", 3, 60],
      ["Vacant", 2, 40],
    ],
  );
  assert.equal(distribution.totalValue, 5);
  assert.equal(distribution.slices.at(-1).color, "#DC2626");

  assert.deepEqual(
    block(report, "fields", "Organizational Overview").fields.map((field) => [
      field.label,
      field.value,
    ]),
    [
      ["Organizational Unit", "Cordillera Administrative Region (DOTr - CAR)"],
      ["Unit Code", "44.0000"],
    ],
  );
  assert.deepEqual(
    block(report, "stats", "Plantilla Item Counts").items.map((item) => [
      item.label,
      item.value,
    ]),
    [
      ["Total Plantilla Items", 5],
      ["Occupied", 3],
      ["Vacant", 2],
    ],
  );
  assert.deepEqual(block(report, "table", "Organizational Units List").rows, [
    ["44.0000", "Cordillera Administrative Region (DOTr - CAR)", 5],
  ]);
  assert.deepEqual(
    block(report, "table", "Plantilla Items (44.0000)").rows,
    [
      [
        "1",
        "Vacant",
        "OSEC-DOTrB-K-002-2024",
        "Division Chief",
        "Key",
        "Vacant",
      ],
    ],
  );
});

test("ALL prints the combined stats, complete unit list and level data", () => {
  const report = buildOverviewReport(
    { ...STATE, organizational: ORG_VIEW, levelUnitCode: "ALL" },
    { now: NOW },
  );

  assert.deepEqual(
    block(report, "fields", "Organizational Overview").fields.map((field) => [
      field.label,
      field.value,
    ]),
    [
      ["Organizational Unit", "All Organizational Units"],
      ["Unit Code", "ALL"],
    ],
  );
  assert.deepEqual(
    block(report, "stats", "Plantilla Item Counts").items.map((item) => [
      item.label,
      item.value,
    ]),
    [
      ["Total Plantilla Items", 7],
      ["Occupied", 5],
      ["Vacant", 2],
    ],
  );
  assert.deepEqual(block(report, "table", "Organizational Units List").rows, [
    ["ALL", "All Organizational Units Combined", 7],
    ["LTO", "Land Transportation Office", 5],
    ["44.0000", "Cordillera Administrative Region (DOTr - CAR)", 5],
    ["45.0000", "Finance Division", 2],
  ]);

  const levels = block(report, "table", "Breakdown by Position Level");
  assert.equal(
    levels.note,
    "All Organizational Units Combined · 7 plantilla items",
  );
  assert.deepEqual(levels.rows, [
    ["K", "Key", 4, 3, 1],
    ["S", "Support to Technical", 3, 2, 1],
    ["", "TOTAL", 7, 5, 2],
  ]);
  const distribution = block(
    report,
    "doughnut",
    "Distribution by Position Level",
  );
  assert.deepEqual(
    distribution.slices.map((slice) => [
      slice.label,
      slice.value,
      +slice.percent.toFixed(1),
    ]),
    [
      ["Key", 3, 42.9],
      ["Support to Technical", 2, 28.6],
      ["Vacant", 2, 28.6],
    ],
  );
  assert.equal(distribution.totalValue, 7);
  assert.equal(levels.rows.at(-1)[4], distribution.slices.at(-1).value);
});

test("the PDF prints the whole organizational list for ALL", async () => {
  const report = buildOverviewReport(
    { ...STATE, organizational: ORG_VIEW, levelUnitCode: "ALL" },
    { now: NOW },
  );

  assert.equal(
    block(report, "table", "Plantilla Items (All Organizational Units)").rows.length,
    2,
  );

  const blob = await exportOverviewPDF(
    { ...STATE, organizational: ORG_VIEW, levelUnitCode: "ALL" },
    { save: false, now: NOW, templateBytes: TEMPLATE_BYTES },
  );
  const { text } = await documentText(blob);
  assert.ok(text.includes("All Organizational Units Combined"));
  assert.ok(text.includes("Land Transportation Office"), "the unit name prints");
  assert.ok(text.includes("44.0000"), "the unit code prints");
  assert.ok(text.includes("Finance Division"), "every unit prints");
  assert.ok(text.includes("Administrative"), "the level prints");
  assert.ok(text.includes("Division Chief"), "ALL's plantilla rows print");
});

test("the donut centre keeps all plantilla items while the ring shows occupied ones", async () => {
  const summary = {
    recordCount: 150,
    occupied: 100,
    vacant: 50,
    levels: [
      { code: "K", name: "Key", color: "#2563eb", total: 40, occupied: 30, vacant: 10 },
      {
        code: "A",
        name: "Administrative",
        color: "#7c3aed",
        total: 110,
        occupied: 70,
        vacant: 40,
      },
    ],
  };
  const allUnit = {
    code: "ALL",
    name: "All Organizational Units",
    listName: "All Organizational Units Combined",
    totalPlantillaItems: 150,
    isAll: true,
    summary,
    items: [],
  };
  const state = {
    ...STATE,
    levelUnitCode: "ALL",
    organizational: {
      unit: { code: "ALL", name: "All Organizational Units", totalPlantillaItems: 150 },
      summary,
      units: [allUnit],
    },
  };
  const distribution = block(
    buildOverviewReport(state, { now: NOW }),
    "doughnut",
    "Distribution by Position Level",
  );

  assert.equal(distribution.totalValue, 150);
  assert.deepEqual(
    distribution.slices.map((slice) => [slice.value, +slice.percent.toFixed(2)]),
    [
      [30, 20],
      [70, 46.67],
      [50, 33.33],
    ],
  );
  assert.equal(distribution.slices.at(-1).color, "#DC2626");

  const blob = await exportOverviewPDF(state, {
    save: false,
    now: NOW,
    templateBytes: TEMPLATE_BYTES,
    sections: ["organizational"],
  });
  const { text } = await documentText(blob);
  assert.ok(text.includes("150"), "the centre total stays 150");
});

test("the PDF prints the Vacant legend indicator with its total and percentage", async () => {
  const blob = await exportOverviewPDF(
    { ...STATE, organizational: ORG_VIEW, levelUnitCode: "44.0000" },
    {
      save: false,
      now: NOW,
      templateBytes: TEMPLATE_BYTES,
      sections: ["organizational"],
    },
  );
  const { text } = await documentText(blob);

  assert.ok(text.includes("Vacant"), "the legend entry prints");
  assert.ok(text.includes("2 (40%)"), "the total and share print together");
});

test("the main Organizational Overview checkbox toggles the whole section", () => {
  assert.ok(
    sectionFor("organizational").children?.length > 0,
    "the section offers its parts as checklist choices",
  );

  const state = {
    ...STATE,
    organizational: ORG_VIEW,
    levelUnitCode: "LTO",
  };
  const on = buildOverviewReport(state, {
    now: NOW,
    sections: ["organizational"],
  });
  for (const title of [
    "Organizational Overview",
    "Plantilla Item Counts",
    "Organizational Units List",
    "Breakdown by Position Level",
    "Distribution by Position Level",
    "Plantilla Items (LTO)",
  ]) {
    assert.ok(block(on, undefined, title), `${title} must print`);
  }

  const off = buildOverviewReport(state, { now: NOW, sections: [] });
  assert.equal(block(off, undefined, "Organizational Overview"), undefined);
  assert.equal(block(off, undefined, "Plantilla Items (LTO)"), undefined);
  assert.deepEqual(off.blocks.map((item) => item.kind), ["title"]);
});

test("choosing only Breakdown by Position Level prints just that block", () => {
  const report = buildOverviewReport(
    {
      ...STATE,
      organizational: ORG_VIEW,
      levelUnitCode: "LTO",
    },
    { now: NOW, sections: ["organizational.breakdown"] },
  );

  assert.ok(block(report, "table", "Breakdown by Position Level"));
  assert.equal(block(report, "doughnut", "Distribution by Position Level"), undefined);
  assert.equal(block(report, "fields", "Organizational Overview"), undefined);
  assert.equal(block(report, "stats", "Plantilla Item Counts"), undefined);
  assert.equal(block(report, "table", "Organizational Units List"), undefined);
  assert.equal(block(report, "table", "Plantilla Items (LTO)"), undefined);
});

test("an unavailable organizational unit prints a message instead of blank figures", () => {
  const report = buildOverviewReport(STATE, { now: NOW });
  assert.deepEqual(block(report, "fields", "Organizational Overview").fields, [
    { label: "Data", value: "No organizational unit data available." },
  ]);
});

test("the export dialog wires the breakdown unit picker", () => {
  const modal = fs.readFileSync(
    path.join(here, "..", "src", "components", "ui", "ExportPreviewModal.jsx"),
    "utf8",
  );
  assert.match(modal, /id="export-org-level-unit"/);
  assert.match(modal, /label="Position-level breakdown unit"/);
  assert.match(modal, /onOrgLevelUnitChange/);

  const dashboard = fs.readFileSync(
    path.join(here, "..", "src", "pages", "Dashboard.jsx"),
    "utf8",
  );
  assert.match(dashboard, /levelUnitCode: exportOrgLevelCode/);
  assert.match(dashboard, /orgUnitOptions=/);
  assert.match(dashboard, /setExportOrgLevelCode\("ALL"\)/);
  assert.match(dashboard, /All Organizational Units/);
  assert.ok(
    OVERVIEW_SECTION_KEYS.includes("organizational.breakdown") &&
      OVERVIEW_SECTION_KEYS.includes("organizational.distribution"),
    "the position-level breakdown and distribution are checklist choices",
  );
});

test("Dashboard donut percentages use the shared formatter", () => {
  const dashboard = fs.readFileSync(
    path.join(here, "..", "src", "pages", "Dashboard.jsx"),
    "utf8",
  );
  assert.match(dashboard, /formatPercent\(/);
  assert.doesNotMatch(dashboard, /toFixed\(1\)/);
  assert.doesNotMatch(dashboard, /\$\{percentage\}%/);
});

test("the export uses its own full roster, refreshed on every open", () => {
  const dashboard = fs.readFileSync(
    path.join(here, "..", "src", "pages", "Dashboard.jsx"),
    "utf8",
  );
  assert.match(dashboard, /getAllOfficialEmployeesForExport\(\)/);
  assert.match(dashboard, /exportOfficialEmployees/);
  assert.match(dashboard, /officialEmployees: exportOfficialEmployees/);
  assert.match(dashboard, /setExportOfficialEmployees\(employees\)/);
  assert.ok(
    /openExportPreview[\s\S]{0,300}loadExportDetails\(\)/.test(dashboard),
    "every export re-reads the roster",
  );
  assert.ok(
    !OVERVIEW_SECTION_KEYS.includes("summary.names"),
    "the removed category option is gone",
  );
});

test("the complete organizational units list paginates with its header repeated", async () => {
  const manyUnits = [
    ORG_UNITS[0],
    ...Array.from({ length: 60 }, (_, index) => {
      const name = `Organizational Unit Number ${index} With A Long Descriptive Name`;
      return {
        code: `44.${String(index).padStart(4, "0")}`,
        name,
        listName: name,
        totalPlantillaItems: index + 1,
      };
    }),
  ];
  const state = {
    ...STATE,
    organizational: { ...ORG_VIEW, units: manyUnits },
  };
  const options = { now: NOW, sections: ["organizational"] };
  const report = buildOverviewReport(state, options);
  const units = block(report, "table", "Organizational Units List");

  assert.equal(units.rows.length, 61);
  assert.deepEqual(units.rows[0], ["ALL", "All Organizational Units Combined", 7]);
  assert.deepEqual(units.rows[60], [
    "44.0059",
    "Organizational Unit Number 59 With A Long Descriptive Name",
    60,
  ]);

  const blob = await exportOverviewPDF(state, {
    save: false,
    templateBytes: TEMPLATE_BYTES,
    ...options,
  });
  const { doc, pages, text } = await documentText(blob);

  assert.ok(doc.getPageCount() > 1, "the whole list spans several pages");
  assert.ok(
    pages.filter((page) =>
      page.join(" ").includes("Organizational Unit Code"),
    ).length >= 2,
    "the table header repeats when the list continues",
  );
  assert.ok(text.includes("All Organizational Units Combined"));
  assert.ok(text.includes("Organizational Unit Number 59"), "the last unit prints");
  assert.ok(!/Page \d+ of \d+/.test(text), "the pages carry no page stamp");
});
