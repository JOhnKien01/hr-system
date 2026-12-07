import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const profileSource = source("../src/pages/ContractServiceProfile.jsx");
const modalSource = source("../src/components/contracts/EditContractRecordModal.jsx");
const apiSource = source("../src/api/contractApi.js");

test("COS/JO contract-record edit, save and delete ask for identity first", () => {
  assert.match(profileSource, /requireAuth\("edit this contract record"\)/);
  assert.match(profileSource, /requireAuth\("save your changes to this contract record"\)/);
  assert.match(profileSource, /requireAuth\(\s*"delete this contract record"/);
  assert.match(profileSource, /"delete the selected contract records"/);
  assert.match(modalSource, /requireAuth\("save your changes to this contract record"\)/);
});

test("the verified passcode travels with the contract-record requests", () => {
  assert.match(
    profileSource,
    /updateContractServiceRecord\(\s*employeeId,\s*editingHistoryId,[\s\S]*?passcode,/,
  );
  assert.match(
    profileSource,
    /deleteContractServiceRecord\(employeeId, recordId, passcode\)/,
  );
  assert.match(apiSource, /updateContractServiceRecord\(employeeId, recordId, data, passcode\)/);
  assert.match(apiSource, /JSON\.stringify\(\{ \.\.\.data, passcode \}\)/);
  assert.match(apiSource, /deleteContractServiceRecord\(employeeId, recordId, passcode\)/);
  assert.match(apiSource, /JSON\.stringify\(\{ passcode \}\)/);
});

test("the passcode is dropped once the pending contract-record action ends", () => {
  assert.match(profileSource, /historyPasscodeRef\.current = ""/);
});
