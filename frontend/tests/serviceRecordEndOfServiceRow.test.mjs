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
const serviceRecordCss = source("../src/styles/pages/ServiceRecord.css");

// The end-of-service row and its cells.
const rowStart = tableSource.indexOf('<tr className="service-end-of-service-row">');
const rowEnd = tableSource.indexOf("</tr>", rowStart);
const rowSource = tableSource.slice(rowStart, rowEnd);

const columnCount = (() => {
  const colgroup = tableSource.slice(
    tableSource.indexOf("<colgroup>"),
    tableSource.indexOf("</colgroup>"),
  );
  return (colgroup.match(/<col /g) || []).length;
})();

test("the end-of-service information is a row inside the table body", () => {
  const tbodyStart = tableSource.indexOf("<tbody>");
  const endOfServiceRow = tableSource.indexOf("service-end-of-service-row");
  const tbodyEnd = tableSource.indexOf("</tbody>");

  assert.ok(tbodyStart > -1, "the table has a body");
  assert.ok(endOfServiceRow > tbodyStart, "the row comes after the body starts");
  assert.ok(endOfServiceRow < tbodyEnd, "the row comes before the body ends");
});

test("the row's cells cover every column of the table", () => {
  const colSpan = Number(rowSource.match(/colSpan=\{(\d+)\}/)?.[1] || 0);
  // selection cell + spanning content cell + action cell
  const covered = 1 + colSpan + 1;

  assert.ok(colSpan > 0, "the content cell spans several columns");
  assert.equal(covered, columnCount);
});

test("the row has its own selection control, independent of the appointment selection", () => {
  assert.match(rowSource, /service-select-cell/);
  assert.match(rowSource, /service-row-checkbox/);
  assert.match(rowSource, /checked=\{separationSelected\}/);
  assert.doesNotMatch(rowSource, /toggleSelected|selectedIds\.includes/);
});

test("the row reuses the three-dot action menu of the appointment rows", () => {
  assert.match(rowSource, /service-record-actions/);
  assert.match(rowSource, /service-action-menu/);
  assert.match(rowSource, /<Ellipsis size=\{16\} \/>/);
  assert.doesNotMatch(rowSource, /service-action-edit|service-action-delete/);
});

test("the shared action menu is right-anchored to its button, not a fixed left offset", () => {
  assert.match(tableSource, /right: Math\.max\(8, window\.innerWidth - rect\.right\)/);
  assert.match(tableSource, /right: contextMenu\.right/);
  assert.doesNotMatch(tableSource, /rect\.right - 140/);
});

test("the end-of-service menu offers Edit and Delete in the shared popup", () => {
  assert.match(tableSource, /openSeparationActionMenu/);
  assert.match(tableSource, /className="employee-context-menu"/);

  const menuStart = tableSource.indexOf("contextMenu.separation ? (");
  assert.ok(menuStart > -1, "the popup branches for the end-of-service row");
  const menuSource = tableSource.slice(
    menuStart,
    tableSource.indexOf("</div>", menuStart),
  );

  assert.match(menuSource, /<span>Edit<\/span>/);
  assert.match(menuSource, /<span>Delete<\/span>/);
  assert.match(menuSource, /setSeparationDeleteOpen\(true\)/);
  assert.match(menuSource, /onAdd\?\.\(\)/);
});

test("removing the details goes through the shared confirmation dialog", () => {
  assert.match(tableSource, /open=\{separationDeleteOpen && !writeRestricted\}/);
  assert.match(tableSource, /confirmRemoveSeparation/);
  assert.match(tableSource, /removeServiceRecordSeparation\(employeeId, actionPasscodeRef\.current\)/);
});

test("the tab uses the same panel and header band as the other profile tabs", () => {
  assert.match(pageSource, /className="service-record-tab"/);
  assert.match(pageSource, /className="service-record-panel"/);
  assert.match(pageSource, /className="service-record-header"/);
  assert.match(pageSource, /<h3>Service Record<\/h3>/);
  assert.match(pageSource, /service-record-add-button/);
  assert.match(serviceRecordCss, /\.service-record-panel \{[^}]*border-radius: 12px;/);
  assert.match(serviceRecordCss, /\.service-record-header \{[^}]*border-bottom: 2px solid var\(--primary-color\);/);
  // The titlebar moved into the page; it must not come back inside the table.
  assert.doesNotMatch(tableSource, /service-table-titlebar/);
  assert.doesNotMatch(serviceRecordCss, /service-record-page-shell/);
});

test("the service record page hands the details to the table instead of rendering a card", () => {
  assert.match(pageSource, /separationDetails=\{separationDisplay\}/);
  assert.match(pageSource, /onSeparationChanged=\{\(\) => loadSeparation\(employeeId\)\}/);
  assert.doesNotMatch(pageSource, /service-record-separation/);
});
