import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const form = read("../src/components/Addform.jsx");
const css = read("../src/styles/components/Addform.css");
const serviceRecordForm = read("../src/components/AddServiceRecordForm.jsx");

test("the Add form only collects personal information and plantilla assignment", () => {
  assert.match(form, /<h3>Personal Information<\/h3>/);
  assert.match(form, /<h3>Plantilla Information<\/h3>/);
  assert.match(form, /label="Employment Status"/);
  assert.match(form, /buildPayload\(formDataRef\.current, \{ employmentType: "Official" \}\)/);
  assert.match(form, /Confirm &amp; Save|Confirm & Save/);
});

test("employment history editors are gone from the Add form", () => {
  for (const removed of [
    "registrationType",
    "historicalRecords",
    "Historical Service Records",
    "Add Historical Record",
    "Actual Original Appointment",
    "Current Employment Information",
    "Initial Appointment Information",
    "appointmentDateFrom",
    "initialDesignation",
    "appointmentSalary",
    "officeEntityDivision",
    "appointmentEmploymentStatusId",
  ]) {
    assert.doesNotMatch(form, new RegExp(removed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `${removed} is absent`);
  }
  assert.doesNotMatch(css, /registration-type-|historical-|existing-warning/);
});

test("the review step says Service Records owns history after registration", () => {
  assert.match(form, /<h3>Review Registration<\/h3>/);
  assert.match(
    form,
    /Employment history and the Original Appointment are recorded in the employee&apos;s Service Records after registration\./,
  );
});

test("the existing Service Records form remains the place to encode history", () => {
  assert.match(serviceRecordForm, /isOriginalAppointment/);
  assert.match(serviceRecordForm, /Mark as Original Appointment/);
  assert.match(
    serviceRecordForm,
    /already has an Original Appointment\. Edit the flagged record and move the flag there instead\./,
  );
});
