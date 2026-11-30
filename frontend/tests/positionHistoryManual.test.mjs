import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as XLSX from "xlsx";

import {
  formatServiceDate,
  holderInitials,
  sortHolders,
  summarizeHolders,
  validateHolderForm,
} from "../src/utils/positionHistory.js";
import {
  buildPositionHistoryRows,
  buildPositionHistoryWorkbook,
  positionHistoryFileName,
} from "../src/utils/positionHistoryExport.js";
import { MOCK_POSITION_HISTORY } from "../src/data/positionHistoryDetail.js";

const root = new URL("../src/", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

const page = read("pages/PositionHistoryDetail.jsx");
const table = read("components/position-history/PositionHistoryTable.jsx");
const formModal = read("components/position-history/PositionHolderFormModal.jsx");
const mock = read("data/positionHistoryDetail.js");
const styles = read("styles/pages/PositionHistoryDetail.css");
const exportUtil = read("utils/positionHistoryExport.js");

test("detail page is backed by the real position history API", () => {
  assert.match(page, /getPositionHistoryDetail/);
  assert.match(page, /createManualHolder/);
  assert.match(page, /updateManualHolder/);
  assert.match(page, /deleteManualHolder/);
  assert.doesNotMatch(page, /MOCK_POSITION_HISTORY/);
  assert.match(page, /PageLoader/);
  assert.match(page, /LoadStateMessage/);
});

test("detail page keeps the committed profile + table layout with real data", () => {
  assert.match(page, /<PositionHistoryOverview position=\{position\} \/>/);
  assert.match(page, /<PositionHistoryTable/);
  assert.match(page, /summary\.previous === 1 \? "Former Incumbent" : "Former Incumbents"/);
  assert.doesNotMatch(page, /phd-notes|phd-header-sub|Manually Recorded/);
  assert.doesNotMatch(styles, /\.phd-notes/);
});

test("old tabs, timeline cards, drawer, and pagination are gone", () => {
  assert.doesNotMatch(page, /Position Details/);
  assert.doesNotMatch(page, /ph-timeline|ph-holder-card|ph-drawer|ph-summary/);
  assert.doesNotMatch(page, /PAGE_SIZE|pagination|pageSize/);
});

test("summary helpers count the fixture's current and previous holders", () => {
  const { holders } = MOCK_POSITION_HISTORY;
  const summary = summarizeHolders(holders);

  assert.equal(summary.total, holders.length);
  assert.equal(summary.previous, 1);
});

test("records sort by service start date, newest first by default", () => {
  const { holders } = MOCK_POSITION_HISTORY;

  assert.equal(sortHolders(holders, "recent")[0].fullName, "TEST TEST TEST");
  assert.equal(sortHolders(holders, "oldest")[0].fullName, "DARIO CASTRO DULAY");
});

test("a newly added record lands by start date, not by entry order", () => {
  const holders = [
    ...MOCK_POSITION_HISTORY.holders,
    {
      id: "manual-new",
      fullName: "OLDER HOLDER",
      employmentStatus: "Permanent",
      startDate: "2019-05-01",
      endDate: "2020-04-30",
      type: "previous",
    },
  ];

  assert.equal(sortHolders(holders, "recent").at(-1).fullName, "OLDER HOLDER");
  assert.equal(sortHolders(holders, "oldest")[0].fullName, "OLDER HOLDER");
});

test("missing dates sort last instead of throwing", () => {
  const ordered = sortHolders(
    [
      { id: "a", fullName: "NO DATE", startDate: "" },
      { id: "b", fullName: "HAS DATE", startDate: "2020-01-01" },
    ],
    "recent",
  );

  assert.equal(ordered[0].fullName, "HAS DATE");
  assert.equal(ordered[1].fullName, "NO DATE");
});

test("form validation requires split names and start date and rejects inverted ranges", () => {
  const empty = validateHolderForm({ firstName: " ", lastName: " ", startDate: "", endDate: "" });
  assert.ok(empty.firstName);
  assert.ok(empty.lastName);
  assert.ok(empty.startDate);

  const inverted = validateHolderForm({
    firstName: "JUAN",
    lastName: "CRUZ",
    startDate: "2023-01-01",
    endDate: "2022-12-31",
  });
  assert.ok(inverted.endDate);

  const valid = validateHolderForm({
    firstName: "JUAN",
    middleName: "D",
    lastName: "CRUZ",
    suffixName: "JR",
    startDate: "2023-01-01",
    endDate: "",
  });
  assert.equal(Object.keys(valid).length, 0);
});

test("dates render as Nov 2, 2021 and initials use the first two names", () => {
  assert.equal(formatServiceDate("2021-11-02"), "Nov 2, 2021");
  assert.equal(formatServiceDate(""), "");
  assert.equal(holderInitials("TEST TEST TEST"), "TT");
});

test("table keeps the grouped blue Service Period header and sticky scrolling", () => {
  assert.match(table, /colSpan=\{2\}/);
  assert.match(table, /Service Period/);
  assert.match(table, /is-current/);
  assert.match(table, /Present/);
  assert.match(styles, /\.phd-period-head\s*\{[^}]*color:\s*var\(--primary-color\)/s);
  assert.match(
    styles,
    /\.phd-table thead th\.phd-period-group\s*\{[^}]*text-align:\s*center/s,
  );
  assert.match(styles, /position:\s*sticky/);
  assert.match(styles, /max-height:/);
});

test("one column set feeds the XLSX and PDF exports", () => {
  const { headers, rows } = buildPositionHistoryRows(MOCK_POSITION_HISTORY.holders);

  assert.deepEqual(headers, [
    "No.",
    "Position Holder",
    "Employment Status",
    "From",
    "To",
    "Type",
    "Record Source",
  ]);
  assert.deepEqual(rows[0], [
    "1",
    "TEST TEST TEST",
    "Permanent",
    "Jan 1, 2023",
    "Present",
    "Current",
    "Employee Record",
  ]);
  assert.equal(rows[1][4], "Dec 31, 2022");
});

test("the XLSX workbook contains the table header and every row", () => {
  const bytes = buildPositionHistoryWorkbook(MOCK_POSITION_HISTORY.holders);
  const workbook = XLSX.read(bytes, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const cells = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });

  assert.equal(workbook.SheetNames[0], "Position History");
  assert.equal(cells[0][1], "Position Holder");
  assert.equal(cells[1][1], "TEST TEST TEST");
  assert.equal(cells[2][1], "DARIO CASTRO DULAY");
  assert.equal(cells[1][4], "Present");
});

test("export file names carry the plantilla item number and the date", () => {
  const fileName = positionHistoryFileName(MOCK_POSITION_HISTORY.position, "xlsx");

  assert.match(
    fileName,
    /^position-history-OSec-DOTrB-ADMIN-AI-001-\d{4}-\d{2}-\d{2}\.xlsx$/,
  );
});

test("the page wires the real exporters instead of placeholder handlers", () => {
  assert.match(page, /exportPositionHistoryXLSX/);
  assert.match(page, /exportPositionHistoryPDF/);
  assert.doesNotMatch(page, /exportPositionHistoryCSV|csv/i);
  assert.doesNotMatch(page, /UI-only|placeholder/i);
});

test("CSV is gone from the export menu and its helper was removed", () => {
  assert.doesNotMatch(page, /CSV/);
  assert.doesNotMatch(exportUtil, /CSV|csv/);
  assert.match(exportUtil, /exportPositionHistoryXLSX/);
  assert.match(exportUtil, /exportPositionHistoryPDF/);
});

test("manual records use the persisted holder endpoints and confirm deletion", () => {
  assert.match(page, /await createManualHolder/);
  assert.match(page, /await updateManualHolder/);
  assert.match(page, /await deleteManualHolder/);
  assert.match(page, /<ConfirmDialog/);
  assert.match(page, /isManualHolder/);
  assert.match(formModal, /firstName/);
  assert.match(formModal, /lastName/);
  assert.match(formModal, /Plantilla Item No/);
  assert.match(formModal, /validateHolderForm/);
});
