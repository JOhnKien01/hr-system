import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src");
const read = (file) => readFileSync(path.join(root, file), "utf8");

test("the employee profile gates personal edits and passes suspension state into writable tabs", () => {
  const source = read("pages/EmployeeProfile.jsx");

  assert.match(source, /if\s*\(suspensionRestrictionActive\)\s*return;/);
  assert.match(source, /<ServiceRecord[\s\S]*?suspensionRestricted=\{suspensionRestrictionActive\}/);
  assert.match(source, /<LeaveRecordsTab[\s\S]*?suspensionRestricted=\{suspensionRestrictionActive\}/);
});

test("the service-record section blocks add flows and forwards suspension restrictions", () => {
  const source = read("pages/ServiceRecord.jsx");

  assert.match(source, /suspensionRestricted\s*=\s*false/);
  assert.match(source, /writeRestricted\s*=\s*readOnly\s*\|\|\s*suspensionRestricted/);
  assert.match(source, /if\s*\(writeRestricted\)\s*return;/);
  assert.match(source, /<ServiceRecordTable[\s\S]*?suspensionRestricted=\{suspensionRestricted\}/);
});

test("service-record mutation handlers and controls honor active suspension", () => {
  const source = read("components/ServiceRecordTable.jsx");

  assert.match(source, /suspensionRestricted\s*=\s*false/);
  assert.match(source, /writeRestricted\s*=\s*readOnly\s*\|\|\s*suspensionRestricted/);
  for (const handler of ["requestSaveEdit", "saveEdit", "confirmDelete", "confirmBulkDelete", "confirmRemoveSeparation"]) {
    assert.match(source, new RegExp(`const ${handler} = async \\([^)]*\\) => \\{\\s*if \\(writeRestricted\\) return;`));
  }
});

test("leave-record tabs disable writes but preserve read-only row actions", () => {
  const tab = read("components/LeaveRecordsTab.jsx");
  const ledger = read("components/LeaveLedgerTable.jsx");
  const year = read("components/LeaveYearSection.jsx");

  assert.match(tab, /suspensionRestricted\s*=\s*false/);
  assert.match(tab, /writeRestricted\s*=\s*readOnly\s*\|\|\s*suspensionRestricted/);
  assert.match(tab, /suspensionRestricted=\{suspensionRestricted\}/);
  assert.match(ledger, /suspensionRestricted\s*=\s*false/);
  assert.match(ledger, /writeRestricted\s*=\s*readOnly\s*\|\|\s*suspensionRestricted/);
  assert.match(ledger, /Action unavailable: This employee is currently under suspension\./);
  assert.match(ledger, /onRowAction\("view"/);
  assert.match(ledger, /onRowAction\("history"/);
  assert.match(year, /suspensionRestricted=\{suspensionRestricted\}/);
});

test("suspension-disabled actions retain layout while suppressing pointer and hover effects", () => {
  const styles = read("styles/pages/EmployeeProfile.css");

  assert.match(styles, /\.suspension-action-disabled[\s\S]*?opacity:\s*0\.48/);
  assert.match(styles, /cursor:\s*not-allowed/);
  assert.match(styles, /pointer-events:\s*none/);
  assert.match(styles, /transition:\s*none/);
});
