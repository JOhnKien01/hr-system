import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const promote = read("../src/components/employees/Promote.jsx");
const profile = read("../src/pages/EmployeeProfile.jsx");
const controller = read("../../backend/controllers/employeeController.js");

test("Promote shows only the plantilla-derived place of assignment", () => {
  assert.doesNotMatch(promote, /officeEntityDivision/);
  assert.doesNotMatch(promote, /promote-field-office/);
  assert.match(promote, /plantilla_place_name/);
  assert.match(promote, /Auto-filled/);
});

test("the promotion payload carries no typed station and the backend falls back to the plantilla place", () => {
  assert.doesNotMatch(profile, /officeEntityDivision/);
  assert.match(
    controller,
    /stationName = stationName \|\| plantilla\.place_name \|\| null/,
  );
});
