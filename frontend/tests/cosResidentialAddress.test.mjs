import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

test("COS/JO add form collects and sends residential address", () => {
  const form = read("../src/components/contracts/ContractServiceAddForm.jsx");
  const validation = read("../src/utils/contractValidation.js");
  assert.match(form, /residential_address:\s*""/);
  assert.match(form, /name="residential_address"/);
  assert.match(form, /residentialAddress:\s*payload\.residential_address/);
  assert.match(validation, /residentialAddress:\s*"residential_address"/);
});

test("COS/JO profile shows and saves residential address", () => {
  const profile = read("../src/pages/ContractServiceProfile.jsx");
  assert.match(profile, /CONTRACT_CONTACT_FIELDS = \[[^\]]*residential_address/);
  assert.match(profile, /label="Residential Address"/);
  assert.match(profile, /residential_address:\s*employee\.residential_address/);
  assert.match(profile, /residential_address:\s*contactDraft\.residential_address/);
});

test("backend contract record reads and writes residential address", () => {
  const controller = read("../../backend/controllers/employeeController.js");
  const validators = read("../../backend/middleware/validators.js");
  const selects = controller.match(/ci\.address AS residential_address/g) || [];
  assert.ok(selects.length >= 2, "contract query selects residential address");
  assert.match(controller, /\{ key: 'residential_address', column: 'address' \}/);
  assert.match(validators, /addressRule\('residential_address'\)/);
});
