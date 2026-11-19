import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const form = read("../src/components/Addform.jsx");
const controller = read("../../backend/controllers/employeeController.js");
const validators = read("../../backend/middleware/validators.js");

test("the Add form opens with two distinct employee types and their descriptions", () => {
  assert.match(form, /registrationType:\s*""/);
  assert.match(form, />Existing Employee</);
  assert.match(form, /Register an existing agency employee using their recorded employment history\./);
  assert.match(form, />New Employee</);
  assert.match(form, /Register a newly appointed employee and record their initial appointment details\./);
});

test("existing employees are searched and verified without personal fields", () => {
  assert.match(form, /getAllEmployees\(\{ q, limit: 20 \}\)/);
  assert.match(form, /getEmployeeById\(employeeId\)/);
  assert.match(form, /getServiceRecordHistory\(employeeId\)/);
  assert.match(form, /latestEffectiveServiceRecord/);
  assert.match(form, /registrationType:\s*"existing"/);
  assert.doesNotMatch(form, /buildPayload\(formDataRef\.current, \{\s*registrationType:\s*"existing"/);
});

test("new employees carry the initial appointment fields into the create payload", () => {
  for (const key of [
    "appointmentDateFrom",
    "initialDesignation",
    "appointmentSalary",
    "officeEntityDivision",
    "employmentStatusId",
  ]) {
    assert.match(form, new RegExp(`${key}:\\s*""`), `${key} is in form state`);
  }
  assert.match(form, /registrationType:\s*"new"/);
  assert.match(form, /buildPayload\(formDataRef\.current, \{\s*registrationType:\s*"new"/);
  assert.match(form, /appointmentEmploymentStatusId:\s*formDataRef\.current\.employmentStatusId/);
});

test("the review step states exactly what happens to the Original Appointment", () => {
  assert.match(form, /A new Original Appointment Service Record will be created for this employee\./);
  assert.match(form, /No new Original Appointment or Service Record will be created\./);
  assert.match(form, /Confirm & Save/);
});

test("the backend enforces the discriminator and seeds one flagged OA transactionally", () => {
  assert.match(validators, /registrationType'\)\s*\.optional[\s\S]*isIn\(\['new', 'existing'\]\)/);
  assert.match(validators, /body\('existingEmployeeId'\)/);
  assert.match(controller, /verifyExistingEmployeeRegistration/);
  assert.match(controller, /insertInitialOriginalAppointment/);
  assert.match(controller, /VALUES \(\?, \?, \?, \?, \?, \?, \?, 'APPOINTMENT', 1\)/);
  assert.match(controller, /reconcileOfficialEmploymentFromServiceRecords\(connection, employment\.official_employment_id\)/);
});
