import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const employeesPage = read("../src/pages/Employees.jsx");
const profileHeader = read("../src/components/employees/ProfileHeader.jsx");
const profileStyles = read("../src/styles/pages/EmployeeProfile.css");

test("Employees list does not inline-route the Plantilla Item Number cell", () => {
  assert.match(employeesPage, /key: "plantilla_item_no"/);
  assert.doesNotMatch(employeesPage, /employee-plantilla-link/);
  assert.doesNotMatch(employeesPage, /openPlantillaHistory/);
  assert.doesNotMatch(employeesPage, /\/position-history\/\$\{plantillaId\}/);
});

test("Employee profile header makes Plantilla Number hoverable and clickable", () => {
  assert.match(profileHeader, /profile-meta-plantilla-link/);
  assert.match(profileHeader, /navigate\(`\/positions\/detail\/\$\{plantillaId\}`\)/);
  assert.match(profileHeader, /title="View plantilla position"/);
  assert.match(profileStyles, /\.profile-meta \.profile-meta-plantilla-link:hover,/);
  assert.match(profileStyles, /\.profile-meta \.profile-meta-plantilla-link:focus-visible\s*\{/);
});
