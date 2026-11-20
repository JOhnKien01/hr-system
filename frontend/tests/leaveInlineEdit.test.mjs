import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const table = readFileSync(new URL("components/LeaveLedgerTable.jsx", root), "utf8");
const css = readFileSync(
  new URL("styles/components/LeaveRecords.css", root),
  "utf8"
);

test("leave rows edit inline with a single editing id and no drawer", () => {
  assert.match(table, /useState\(null\)[\s\S]*editingId/);
  assert.doesNotMatch(table, /LeaveEditDrawer/);
  assert.match(table, /service-record-editing/);
  assert.match(table, /service-action-save/);
  assert.match(table, /service-action-cancel/);
  assert.match(table, /type="number"/);
  assert.match(table, /<DatePicker/);
  assert.match(table, /Reason for this change/);
});

test("grouped VL+SL rows choose one line and send its ledger id", () => {
  assert.match(table, /editLineType/);
  assert.match(table, /changeLine\(record, event\.target\.value\)/);
  assert.match(table, /ledgerId: lineId\(record, lineType\)/);
});

test("invalid drafts stay in edit mode and errors do not close the row", () => {
  assert.match(table, /validateDraft\(draft\)/);
  assert.match(table, /if \(Object\.keys\(nextErrors\)\.length > 0\) return/);
  const catchBlock = table.slice(
    table.indexOf("catch (err)"),
    table.indexOf("finally")
  );
  assert.match(catchBlock, /showError/);
  assert.doesNotMatch(catchBlock, /cancelEdit/);
});

test("the ledger wrapper is the one the CSS styles and columns have fixed widths", () => {
  assert.match(css, /\.leave-ledger-wrapper\.service-table-wrapper \{ overflow-x: auto; \}/);
  assert.match(css, /\.leave-ledger \{ width: 100%; min-width: 1086px;/);
  assert.match(css, /\.leave-col-daction-date \{ width: 108px; \}/);
});
