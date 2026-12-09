import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const tableSource = source("../src/components/service-records/ServiceRecordTable.jsx");
const pageSource = source("../src/pages/ServiceRecord.jsx");
const stylesSource = source("../src/styles/components/ServiceRecordTable.css");

// The whole helper (dates, status and JSX), not just the <tr> element, so the
// computed label strings are covered too.
const helperStart = tableSource.indexOf("const renderSuspensionRow");
const helperEnd = tableSource.indexOf("\n  };", helperStart) + "\n  };".length;
const rowSource = tableSource.slice(helperStart, helperEnd);

test("each suspension renders as its own dedicated row inside the table body", () => {
  const tbody = tableSource.slice(
    tableSource.indexOf("<tbody>"),
    tableSource.indexOf("</tbody>"),
  );

  assert.match(tableSource, /const renderSuspensionRow = \(item, index, number\)/);
  assert.ok((tbody.match(/renderSuspensionRow\(/g) || []).length >= 2);
  assert.match(rowSource, /key=\{rowKey\}/);
});

test("suspension rows are interleaved by From date, not appended after appointments", () => {
  assert.match(tableSource, /suspensionCountsBeforeRecords = records\.map/);
  assert.match(tableSource, /suspensionStarts\.filter\(\(start\) => start <= recordStart\)/);
  assert.match(tableSource, /\.slice\(previousCount, dueCount\)/);
  assert.match(tableSource, /\.\.\.insertedSuspensions/);
  assert.match(tableSource, /suspensionRows\.slice\(trailingSuspensionCount\)/);
  assert.match(tableSource, /recordIndex \+ dueCount \+ 1/);
  assert.doesNotMatch(tableSource, /let suspensionCursor/);
});

// The three sections of the row, in DOM order.
const bandStart = rowSource.indexOf("<td colSpan=");
const actionStart = rowSource.indexOf(
  "service-record-actions service-suspension-actions",
);
const numberSection = rowSource.slice(0, bandStart);
const bandEnd = rowSource.lastIndexOf("<td", actionStart);
const bandSection = rowSource.slice(bandStart, bandEnd);
const actionSection = rowSource.slice(actionStart);

test("each suspension is ONE row split into number, information and action sections", () => {
  const colgroup = tableSource.slice(
    tableSource.indexOf("<colgroup>"),
    tableSource.indexOf("</colgroup>"),
  );
  const columnCount = (colgroup.match(/<col /g) || []).length;

  assert.equal((rowSource.match(/<tr/g) || []).length, 1, "one row element");
  assert.equal((rowSource.match(/<td/g) || []).length, 3, "number, band and action cells");

  // First column: the row number, aligned like the appointment rows.
  assert.match(numberSection, /className="service-select-cell service-suspension-select"/);
  assert.match(numberSection, /service-row-number">\{number\}/);

  // Middle section: one merged cell covering every remaining column but the
  // action cell.
  assert.match(bandSection, /className="service-suspension-cell"/);
  assert.match(bandSection, new RegExp(`colSpan=\\{${columnCount - 2}\\}`));

  // Last column: the three-dots menu only.
  assert.match(actionSection, /service-record-actions service-suspension-actions/);
  assert.match(actionSection, /openSuspensionActionMenu/);
  assert.doesNotMatch(bandSection, /openSuspensionActionMenu/, "the menu stays out of the band");
});

test("suspension details never land in the appointment, salary or separation columns", () => {
  assert.doesNotMatch(rowSource, /service-suspension-from/);
  assert.doesNotMatch(rowSource, /service-suspension-to/);
  assert.doesNotMatch(rowSource, /service-suspension-cause/);
  assert.doesNotMatch(rowSource, /<td \/>/, "no per-column filler cells");
  assert.equal(
    (bandSection.match(/<td/g) || []).length,
    1,
    "the band is a single merged cell",
  );
  assert.doesNotMatch(bandSection, /service-checkbox/);
});

test("suspension content is arranged in one compact line", () => {
  assert.equal(
    (rowSource.match(/className="service-suspension-line /g) || []).length,
    1,
    "one content line",
  );
  assert.match(rowSource, /service-suspension-line-main/);
  assert.doesNotMatch(rowSource, /service-suspension-line-meta/);
  // No stacked per-field blocks (the old card layout).
  assert.doesNotMatch(rowSource, /service-suspension-fields/);
  assert.doesNotMatch(rowSource, /service-suspension-field"/);
});

test("the line carries the label, the period, the duration and the remarks", () => {
  const mainLine = bandSection.slice(bandSection.indexOf("service-suspension-line-main"));

  assert.match(mainLine, /SUSPENDED/);
  assert.match(mainLine, /\$\{periodStart\} – \$\{periodEnd\}/);
  assert.match(rowSource, /periodStart = start \? formatDisplayDate\(start\) : "No start date recorded"/);
  assert.match(rowSource, /periodEnd = end \? formatDisplayDate\(end\) : "No end date recorded"/);
  assert.match(mainLine, /service-suspension-duration/);
  assert.match(mainLine, /service-suspension-note-label">Remarks:/);
  assert.match(mainLine, /\{remarks\}/);
  assert.match(rowSource, /No remarks recorded\./);
  assert.match(actionSection, /openSuspensionActionMenu/);
  assert.ok(
    actionStart > bandStart,
    "the three-dots menu sits in the last column, after the information band",
  );
});

test("the duration is its own section, separate from the suspension period", () => {
  const periodIndex = rowSource.indexOf('className="service-suspension-period"');
  const durationIndex = rowSource.indexOf("service-suspension-duration");
  const remarksIndex = rowSource.indexOf("service-suspension-remarks");

  assert.ok(periodIndex > -1, "the period section exists");
  assert.ok(durationIndex > -1, "the duration section exists");
  assert.ok(remarksIndex > -1, "the remarks section exists");
  assert.ok(
    periodIndex < durationIndex && durationIndex < remarksIndex,
    "the duration is its own section, between the period and the remarks",
  );
});

test("the type word, the status badge and the completion label are gone", () => {
  assert.doesNotMatch(rowSource, /service-suspension-type/);
  assert.doesNotMatch(rowSource, /suspension-status/);
  assert.doesNotMatch(rowSource, /suspensionStatusClass|SUSPENSION_STATUS/);
  assert.doesNotMatch(rowSource, /\{detailStatus\}/);
  assert.doesNotMatch(rowSource, /"Completed:"|"Lifted:"/);
  assert.doesNotMatch(rowSource, /removed_on/, "no closing date on the row");
});

test("only Active suspensions keep the red information-band background", () => {
  assert.match(
    rowSource,
    /getSuspensionStatus\(item\) === "Active" \? "service-suspension-row--active" : ""/,
  );
  assert.match(
    stylesSource,
    /tr\.service-suspension-row--active td\.service-suspension-cell \{[^}]*background: color-mix/,
  );
  assert.match(
    stylesSource,
    /tr\.service-suspension-row--active:hover td\.service-suspension-cell \{[^}]*background: color-mix/,
  );
  assert.match(
    stylesSource,
    /tr\.service-suspension-row td\.service-suspension-cell \{[^}]*background: var\(--bg-secondary\)/,
  );
  const activeCellStyle = stylesSource.match(
    /tr\.service-suspension-row--active td\.service-suspension-cell \{([^}]*)\}/,
  )?.[1] || "";
  const defaultCellStyle = stylesSource.match(
    /tr\.service-suspension-row td\.service-suspension-cell \{([^}]*)\}/,
  )?.[1] || "";
  assert.match(activeCellStyle, /border-top: 1px solid var\(--danger-color\)/);
  assert.match(activeCellStyle, /border-bottom: 1px solid var\(--danger-color\)/);
  assert.doesNotMatch(defaultCellStyle, /border-(top|bottom): 1px solid var\(--danger-color\)/);
});

test("Served and Lifted suspensions are never filtered out of the ledger", () => {
  assert.doesNotMatch(tableSource, /isSuspensionRemoved/);
  assert.doesNotMatch(tableSource, /\.filter\(\(item\) => !isSuspensionRemoved/);
  assert.match(tableSource, /const suspensionRows = suspensionRecords\s*\n\s*\.sort/);
});

test("the page hides mirrored rows and passes the suspension history to the table", () => {
  assert.match(pageSource, /suspensionRecordIds/);
  assert.match(pageSource, /appointmentRecords = records\.filter/);
  assert.match(pageSource, /records=\{appointmentRecords\}/);
  assert.match(pageSource, /suspensionRecords=\{suspensionRecords\}/);
});

test("a suspension mirror is classified from the history row itself, before the suspension history loads", () => {
  // The service-history rows already carry the suspension link (backend
  // exposes personnel_suspension.suspension_id on mirrored rows). The
  // appointment list must hide a mirror as soon as that link is present —
  // not wait for the separately fetched suspension history to resolve.
  assert.match(pageSource, /suspensionRecordIds/);
  assert.match(
    pageSource,
    /Boolean\(Number\(record\?\.suspension_id\)\)/,
    "the filter must read the row's own suspension_id, not only the loaded history set",
  );
});

test("the merged row centers its text group without card styling", () => {
  const rowStyleStart = stylesSource.indexOf("tr.service-suspension-row {");
  const cellStyleStart = stylesSource.indexOf("td.service-suspension-cell {");
  const recordStyleStart = stylesSource.indexOf(".service-suspension-record {");
  const lineStyleStart = stylesSource.indexOf(".service-suspension-line {");

  assert.ok(rowStyleStart > -1, "the row has a scoped background rule");
  assert.ok(cellStyleStart > -1, "the merged cell has its own padding rule");
  assert.ok(recordStyleStart > -1, "the content stacks its two lines");
  assert.ok(lineStyleStart > -1, "each line uses equal-width centered sections");

  const rowStyle = stylesSource.slice(rowStyleStart, stylesSource.indexOf("}", rowStyleStart));
  assert.doesNotMatch(rowStyle, /color-mix|--danger/, "the tint belongs to the middle section only");
  assert.match(rowStyle, /var\(--bg-secondary\)/);

  const cellStyle = stylesSource.slice(cellStyleStart, stylesSource.indexOf("}", cellStyleStart));
  assert.match(cellStyle, /var\(--bg-secondary\)/, "the band defaults to the table surface");
  assert.match(cellStyle, /padding: 0/);
  assert.match(cellStyle, /vertical-align: middle/);

  const recordStyle = stylesSource.slice(
    recordStyleStart,
    stylesSource.indexOf("}", recordStyleStart),
  );
  assert.match(recordStyle, /flex-direction: column/);
  assert.match(recordStyle, /padding: 4px 12px/);
  assert.doesNotMatch(recordStyle, /border-radius/, "no card styling");

  const lineStyle = stylesSource.slice(lineStyleStart, stylesSource.indexOf("}", lineStyleStart));
  assert.match(lineStyle, /display: grid/);
  assert.match(lineStyle, /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(lineStyle, /justify-items: center/);
  assert.match(lineStyle, /align-items: center/);
  assert.match(lineStyle, /gap: 0 16px/);
  assert.match(lineStyle, /font-size: var\(--font-size-table\)/);

  // A long note is ellipsised, so the entry stays one line and the fixed table
  // layout never gains horizontal scroll.
  const remarkStyleStart = stylesSource.indexOf(".service-suspension-remarks {");
  const remarkStyle = stylesSource.slice(
    remarkStyleStart,
    stylesSource.indexOf("}", remarkStyleStart),
  );
  assert.match(remarkStyle, /text-overflow: ellipsis/);
  assert.match(remarkStyle, /white-space: nowrap/);

  const mobileQueryStart = stylesSource.indexOf("@media (max-width: 640px)");
  const mobileLineStart = stylesSource.indexOf(".service-suspension-line {", mobileQueryStart);
  const mobileLineStyle = stylesSource.slice(
    mobileLineStart,
    stylesSource.indexOf("}", mobileLineStart),
  );
  assert.match(mobileLineStyle, /grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(mobileLineStyle, /justify-items: center/);
});

test("the number and action sections stay on the plain table surface", () => {
  const start = stylesSource.indexOf("td.service-suspension-select,");
  assert.ok(start > -1, "both plain sections share one rule");

  const plainStyle = stylesSource.slice(start, stylesSource.indexOf("}", start));
  assert.match(plainStyle, /td\.service-suspension-actions/);
  assert.match(plainStyle, /var\(--bg-secondary\)/);
  assert.doesNotMatch(plainStyle, /color-mix|--danger/);
});
