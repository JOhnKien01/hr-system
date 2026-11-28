import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const tableSource = source("../src/components/ServiceRecordTable.jsx");
const pageSource = source("../src/pages/ServiceRecord.jsx");
const stylesSource = source("../src/styles/components/ServiceRecordTable.css");

const rowStart = tableSource.indexOf('<tr key={rowKey} className="service-suspension-row">');
const rowEnd = tableSource.indexOf("</tr>", rowStart);
const rowSource = tableSource.slice(rowStart, rowEnd);

test("each suspension renders its own dedicated row inside the table body", () => {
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

test("removed suspensions stay in history, not in the Service Record ledger", () => {
  assert.match(tableSource, /isSuspensionRemoved,/);
  assert.match(tableSource, /\.filter\(\(item\) => !isSuspensionRemoved\(item\)\)/);
  assert.doesNotMatch(rowSource, /REMOVED/);
});

test("the dedicated row puts each value under its own column", () => {
  const cells = (rowSource.match(/<td/g) || []).length;
  const colgroup = tableSource.slice(
    tableSource.indexOf("<colgroup>"),
    tableSource.indexOf("</colgroup>"),
  );
  assert.equal(cells, (colgroup.match(/<col /g) || []).length);

  assert.match(rowSource, /className="service-suspension-from"/);
  assert.match(rowSource, /className="service-suspension-to"/);
  assert.match(rowSource, /service-suspended-badge/);
  assert.match(rowSource, /title="Duration"/);
  assert.match(tableSource, /item\?\.leave_without_pay \|\| formatSuspensionDuration/);
  assert.match(rowSource, /className="service-suspension-cause"/);
  assert.match(rowSource, /SUSPENDED/);
});

test("the SUSPENDED badge and reason live in Date / Cause, not Status", () => {
  const causeCellStart = rowSource.indexOf('className="service-suspension-cause"');
  const badgeStart = rowSource.indexOf("service-suspended-badge");
  const blankCells = (rowSource.match(/<td \/>/g) || []).length;

  assert.ok(causeCellStart > -1, "the Date / Cause cell is present");
  assert.ok(badgeStart > causeCellStart, "the badge is inside that cell");
  assert.match(rowSource, /cause && <span className="service-suspension-reason">\{cause\}<\/span>/);
  assert.doesNotMatch(rowSource, /NotSpecified/, "an undetailed suspension shows only the badge");
  assert.equal(blankCells, 4, "Designation, Status, Salary and Station stay blank");
  assert.doesNotMatch(rowSource, /renderValue\(""\)/, "no stray Not Specified in employment columns");
});

test("the page hides mirrored rows and passes the suspension history to the table", () => {
  assert.match(pageSource, /suspensionRecordIds/);
  assert.match(pageSource, /appointmentRecords = records\.filter/);
  assert.match(pageSource, /records=\{appointmentRecords\}/);
  assert.match(pageSource, /suspensionRecords=\{suspensionRecords\}/);
});

test("the dedicated row has its own special-row styling and badge", () => {
  const rowStyleStart = stylesSource.indexOf("tr.service-suspension-row {");
  const badgeStyleStart = stylesSource.indexOf(".service-suspended-badge {");
  const causeContentStart = stylesSource.indexOf(".service-suspension-cause-content {");

  assert.ok(rowStyleStart > -1, "the row has a scoped background rule");
  assert.ok(badgeStyleStart > -1, "the badge has a scoped style");
  assert.ok(causeContentStart > -1, "the cause cell wraps badge and reason");
  const rowStyle = stylesSource.slice(rowStyleStart, stylesSource.indexOf("}", rowStyleStart));
  assert.match(rowStyle, /color-mix/);
  const badgeStyle = stylesSource.slice(badgeStyleStart, stylesSource.indexOf("}", badgeStyleStart));
  const causeContentStyle = stylesSource.slice(
    causeContentStart,
    stylesSource.indexOf("}", causeContentStart),
  );
  assert.match(badgeStyle, /border-radius: 999px/);
  assert.match(badgeStyle, /var\(--danger-color\)/);
  assert.match(causeContentStyle, /flex-wrap: wrap/);
  assert.match(causeContentStyle, /justify-content: center/, "the badge is centred in the cell");
});
