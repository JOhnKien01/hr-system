import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const dashboard = read("../src/pages/Dashboard.jsx");
const employees = read("../src/pages/Employees.jsx");
const contracts = read("../src/pages/ContractofService.jsx");
const orgDashboard = read(
  "../src/components/organizational-unit/OrganizationalUnitDashboard.jsx",
);

test("the orphaned per-page poll utility is gone", () => {
  assert.ok(
    !existsSync(
      fileURLToPath(new URL("../src/utils/useAutoRefresh.js", import.meta.url)),
    ),
    "no second scheduler utility may remain",
  );
});

test("the two duplicate per-page polls are gone", () => {
  for (const [name, source] of [["Dashboard", dashboard], ["Employees", employees]]) {
    assert.doesNotMatch(source, /useAutoRefresh/, `${name} must not poll separately`);
    assert.doesNotMatch(
      source,
      /dashboard-refresh-status/,
      `${name} must not publish a second status channel`,
    );
  }
});

test("the main datasets remain registered with the central bus", () => {
  assert.match(dashboard, /useRegisterRefresh\(\s*"dashboard"/);
  assert.match(employees, /useRegisterRefresh\(\s*"employees"/);
  assert.match(contracts, /useRegisterRefresh\(\s*"contracts"/);
});

test("organizational units and vacant plantilla items refresh silently", () => {
  assert.match(orgDashboard, /useRegisterRefresh\(\s*"organizational"/);
  assert.match(dashboard, /useRegisterRefresh\(\s*"vacant-plantilla"/);
  assert.match(orgDashboard, /getOrganizationalUnitsOverview\(\)/);
  assert.match(dashboard, /getDropdownOptions\(\)/);
  assert.match(orgDashboard, /silent:\s*true/);
  assert.match(dashboard, /silent:\s*true/);
});
