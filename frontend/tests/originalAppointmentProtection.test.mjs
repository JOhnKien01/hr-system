import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const tableSource = source("../src/components/service-records/ServiceRecordTable.jsx");
const stylesSource = source("../src/styles/components/ServiceRecordTable.css");
const backendSource = source("../../backend/controllers/employeeController.js");

const protectedMessage =
  "Original Appointment records are protected because they establish the employee's initial employment history. Use the authorized correction process if this record contains incorrect information.";
const shortHint = "Protected — use Correct to fix.";

test("the full explanation stays on the API error; the UI uses a short hint", () => {
  assert.ok(backendSource.includes(protectedMessage));
  assert.ok(tableSource.includes(shortHint));
  assert.ok(!tableSource.includes(protectedMessage), "the long text is not rendered in the popup");
});

test("the flagged Original Appointment is protected even when it is the only record", () => {
  const protectedStart = tableSource.indexOf("const findProtectedRecordId");
  const protectedEnd = tableSource.indexOf("const protectedRecordId", protectedStart);
  const code = tableSource.slice(protectedStart, protectedEnd);

  assert.match(code, /records\.find\(isOriginalAppointment\)/);
  assert.match(code, /if \(flagged\) return flagged\.service_record_id/);
  // The legacy fallback (earliest row) still needs more than one record;
  // the flagged record is returned before that check.
  assert.ok(
    code.indexOf("if (flagged)") < code.indexOf("records.length <= 1"),
    "the OA check happens before the single-record fallback",
  );
});

test("the protected row carries a visible lock and the Void action is disabled", () => {
  assert.match(tableSource, /className="service-lock-badge service-oa-protected"/);
  assert.match(tableSource, /isOriginalAppointment\(contextMenu\.record\)\s*\n\s*\? <Lock size=\{15\} \/>/);
  assert.match(tableSource, /disabled=\{\s*contextMenu\.record\.service_record_id === protectedRecordId\s*\}/);
  assert.match(stylesSource, /\.service-oa-protected/);
});

test("the Original Appointment offers a separate correction action with identity and reason", () => {
  assert.match(
    tableSource,
    /isOriginalAppointment\(contextMenu\.record\) \? "Correct" : "Edit"/,
  );
  assert.match(tableSource, /requireAuth\("edit this Service Record"\)/);
  assert.match(tableSource, /requireAuth\("save your changes to this Service Record"\)/);
  assert.match(tableSource, /Correction reason <em>\(required\)<\/em>/);
  assert.match(tableSource, /This is the employee's Original Appointment\. It cannot be voided or deleted/);
});

test("bulk void cannot select a protected record", () => {
  const selectionStart = tableSource.indexOf("const isDeletableRecord");
  const selectionEnd = tableSource.indexOf("const formatSeparationDisplay", selectionStart);
  assert.match(
    tableSource.slice(selectionStart, selectionEnd),
    /record\.service_record_id !== protectedRecordId/,
  );
});
