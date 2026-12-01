import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const source = (relativePath) =>
  fs.readFileSync(path.join(root, relativePath), "utf8");

const tab = source("frontend/src/components/Suspension.jsx");
const form = source("frontend/src/components/SuspensionForm.jsx");
const profile = source("frontend/src/pages/EmployeeProfile.jsx");
const api = source("frontend/src/api/employeeApi.js");
const routes = source("backend/routes/employeeRoutes.js");
const controller = source("backend/controllers/employeeController.js");

test("only an active suspension offers Edit; ended and removed rows are read-only", () => {
  assert.match(tab, /status !== SUSPENSION_STATUS\.SERVED/);
  assert.match(tab, /!isRemoved\(item\)/);
  assert.match(tab, /className="suspension-history-edit-btn"/);
  assert.match(tab, /onClick=\{\(\) => onEdit\(item\)\}/);
  assert.match(tab, /readOnly/);
});

test("a live suspension is soft-removed; a removed one is permanently deleted", () => {
  assert.match(tab, /isRemoved\(item\)/);
  assert.match(tab, /await deleteSuspension\(/);
  assert.match(tab, /await removeSuspension\(/);
  assert.match(tab, /"Removed from Suspension Records"/);
  assert.match(tab, /Remove from active suspensions \(kept in history\)/);
  assert.match(tab, /<Trash2 size=\{15\} \/>/);
  assert.doesNotMatch(tab, /Archive/);
  assert.match(tab, /remove this suspension from active records \(it stays in history\)/);
  assert.match(tab, /Suspension removed from active records \(kept in history\)\./);
  assert.doesNotMatch(tab, /deletePassword|SecurityPasscodeField/);
});

test("the removal prompt follows the configured PIN or alphanumeric lock type", () => {
  const authDialog = source("frontend/src/components/ServiceRecordAuthDialog.jsx");
  assert.match(tab, /useServiceRecordAuth/);
  assert.match(tab, /ServiceRecordAuthDialog/);
  assert.match(tab, /onVerified=\{finishAuth\}/);
  assert.match(tab, /onCancel=\{\(\) => finishAuth\(null\)\}/);
  assert.match(authDialog, /passcodeType === "pin"/);
  assert.match(authDialog, /<PinInput/);
  assert.match(authDialog, /<SecurityPasscodeField/);
});

test("editing prefills the selected row and updates that exact suspension", () => {
  assert.match(form, /suspension\?\.start_date/);
  assert.match(form, /suspension\?\.end_date/);
  assert.match(form, /suspension\?\.remarks/);
  assert.match(form, /suspension \? "Edit Suspension" : "Add Suspension"/);
  assert.match(profile, /suspension=\{editingSuspension\}/);
  assert.match(profile, /updateSuspension\(id, target\.suspension_id, payload\)/);
  assert.match(profile, /onEdit=\{\(item\) => \{/);
  assert.match(profile, /readOnly=\{isHistorical\}/);
});

test("the DELETE endpoint only accepts already-removed history rows", () => {
  assert.match(api, /export async function deleteSuspension/);
  assert.match(api, /method: "DELETE"/);
  assert.match(routes, /router\.delete\('\/employees\/:id\/suspensions\/:suspensionId'/);
  const start = controller.indexOf("exports.deleteSuspension =");
  const deleteController = controller.slice(start, start + 2200);
  assert.match(deleteController, /removed_at IS NOT NULL/);
  assert.match(deleteController, /history record not found/);
});

test("the removal action is validated, sent and stored — not inferred from dates", () => {
  const validator = source("backend/middleware/validators.js");
  assert.match(profile, /removeSuspension\(id, targetId, data\.reason \|\| data\.remarks \|\| "", data\.action\)/);
  assert.match(api, /body: JSON\.stringify\(\{ reason, action \}\)/);
  assert.match(validator, /isIn\(\['COMPLETED', 'LIFTED'\]\)/);
  assert.match(controller, /removal_action = \?/);
});
