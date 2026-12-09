import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const dialogSource = source("../src/components/service-records/ServiceRecordAuthDialog.jsx");
const tableSource = source("../src/components/service-records/ServiceRecordTable.jsx");
const addFormSource = source("../src/components/service-records/AddServiceRecordForm.jsx");
const apiSource = source("../src/api/employeeApi.js");

test("the identity dialog follows the configured Application Lock method", () => {
  assert.match(dialogSource, /passcodeType === "pin"/);
  assert.match(dialogSource, /<PinInput/);
  assert.match(dialogSource, /<SecurityPasscodeField/);
  assert.match(dialogSource, /verifyPasscode\(value\)/);
  // A rejected or locked verification never calls the caller's action.
  assert.match(dialogSource, /if \(!result\.ok\)/);
});

test("editing, saving, voiding and separation removal ask for identity first", () => {
  assert.match(tableSource, /requireAuth\("edit this Service Record"\)/);
  assert.match(tableSource, /requireAuth\("save your changes to this Service Record"\)/);
  assert.match(tableSource, /requireAuth\("void this Service Record"\)/);
  assert.match(tableSource, /"void the selected Service Records"/);
  assert.match(tableSource, /"remove the end-of-service information"/);
  assert.match(addFormSource, /"remove the end-of-service information"/);
});

test("the verified passcode travels with the write request", () => {
  assert.match(
    tableSource,
    /updateServiceRecord\(employeeId, editingId, \{[\s\S]*?\}, actionPasscodeRef\.current\)/,
  );
  assert.match(
    tableSource,
    /voidServiceRecord\(employeeId, id, reason, actionPasscodeRef\.current\)/,
  );
  assert.match(apiSource, /updateServiceRecord\(employeeId, srId, recordData, passcode\)/);
  assert.match(apiSource, /voidServiceRecord\(employeeId, srId, reason, passcode\)/);
  assert.match(apiSource, /removeServiceRecordSeparation\(employeeId, passcode\)/);
});

test("the passcode is dropped once the pending action ends", () => {
  assert.match(tableSource, /actionPasscodeRef\.current = ""/);
  assert.match(addFormSource, /removeSeparationPasscodeRef\.current = ""/);
});
