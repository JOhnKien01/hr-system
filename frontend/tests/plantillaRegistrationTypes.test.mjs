import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const form = read("../src/components/Addform.jsx");
const controller = read("../../backend/controllers/employeeController.js");
const validators = read("../../backend/middleware/validators.js");

test("the Add form opens with the two correctly described employee types", () => {
  assert.match(form, /registrationType:\s*""/);
  assert.match(form, />Previously Employed Employee</);
  assert.match(
    form,
    /Register an employee who was already working in the agency before HRIS implementation\. Encode their existing employment history\./,
  );
  assert.match(form, />Newly Appointed Employee</);
  assert.match(
    form,
    /Register an employee receiving their first appointment in the agency\. Record their initial appointment details\./,
  );
});

test("there is no 'search an HRIS employee' workflow left in the Add form", () => {
  assert.doesNotMatch(form, /Find Existing Employee/);
  assert.doesNotMatch(form, /getAllEmployees/);
  assert.doesNotMatch(form, /getEmployeeById/);
  assert.doesNotMatch(form, /getServiceRecordHistory/);
  assert.doesNotMatch(form, /existingEmployeeId/);
  assert.doesNotMatch(form, /selectedExisting/);
});

test("previously employed hires encode real history instead of a generated appointment", () => {
  assert.match(form, /historicalRecords:\s*\[\]/);
  assert.match(form, /newHistoricalRecord/);
  assert.match(form, /historical-records-section/);
  assert.match(form, /Add Historical Record/);
  assert.match(form, /Actual Original Appointment/);
  assert.match(form, /setHistoricalOriginal/);
  assert.match(form, /validateHistoricalRecords/);
  assert.match(form, /effective on or before today/);
  assert.match(form, /chronological order without overlapping dates/);
  assert.match(form, /latestEnteredRecord/);
  assert.match(form, /historicalRecords:\s*formDataRef\.current\.historicalRecords\.map/);
  assert.doesNotMatch(form, /registrationType:\s*"existing",[\s\S]{0,80}existingEmployeeId/);
  assert.match(form, /buildPayload\(formDataRef\.current, \{\s*registrationType:\s*formDataRef\.current\.registrationType/);
});

test("newly appointed hires carry the initial appointment fields into the create payload", () => {
  for (const key of [
    "appointmentDateFrom",
    "initialDesignation",
    "appointmentSalary",
    "officeEntityDivision",
    "employmentStatusId",
  ]) {
    assert.match(form, new RegExp(`${key}:\\s*""`), `${key} is in form state`);
  }
  assert.match(form, /registrationType:\s*formDataRef\.current\.registrationType/);
  assert.match(form, /appointmentEmploymentStatusId:\s*formDataRef\.current\.employmentStatusId/);
});

test("the review step states exactly what happens to the Original Appointment", () => {
  assert.match(form, /A new Original Appointment Service Record will be created for this employee\./);
  assert.match(
    form,
    /No new Original Appointment will be created — the flagged record above is the actual\s+Original Appointment encoded from the employee/,
  );
  assert.match(form, /Confirm & Save/);
});

test("the backend creates a person for both types and seeds one flagged OA only for new hires", () => {
  assert.match(validators, /registrationType'\)\s*\.optional[\s\S]*isIn\(\['new', 'existing'\]\)/);
  assert.match(validators, /body\('historicalRecords'\)/);
  assert.doesNotMatch(validators, /body\('existingEmployeeId'\)/);
  assert.match(controller, /insertHistoricalServiceRecords/);
  assert.match(controller, /normalizeHistoricalRecords/);
  assert.match(controller, /registrationType === 'existing'/);
  assert.match(controller, /VALUES \(\?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?\)/);
  assert.match(controller, /reconcileOfficialEmploymentFromServiceRecords\(connection, employment\.official_employment_id\)/);
});
