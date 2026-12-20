import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { permissionAllows } from "../src/utils/permissions.js";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

const gate = read("components/ui/RequirePermission.jsx");
const routes = read("routes/index.jsx");

test("permissionAllows grants a missing view action when view is granted", () => {
  const perms = {
    employees: { view: true, edit: false, serviceRecordsView: false },
    contracts: { view: false, edit: false },
  };
  assert.equal(permissionAllows(perms, "employees", "view"), true);
  assert.equal(permissionAllows(perms, "employees", "serviceRecordsView"), true);
  assert.equal(permissionAllows(perms, "employees", "edit"), false);
  assert.equal(permissionAllows(perms, "contracts", "view"), false);
  assert.equal(permissionAllows(null, "employees", "view"), true);
});

test("RequirePermission reads live account permissions and renders AccessDenied", () => {
  assert.match(gate, /usePermissions\(\)/);
  assert.match(gate, /permissionAllows\(perms,/);
  assert.match(gate, /<AccessDenied pageName=\{pageName\} className=\{className\} \/>/);
  assert.match(gate, /checks\?\.length \? checks : \[\{ module, action \}\]/);
});

test("pages and settings sections are wrapped in RequirePermission with real guards", () => {
  for (const fragment of [
    'module="dashboard" action="view" pageName="Dashboard"',
    'module="employees" action="view" pageName="Employee Records"',
    'module="employees" action="view" pageName="Employee Profile"',
    'module="contracts" action="view" pageName="Contract of Service"',
    'module="contracts" action="view" pageName="Contract of Service Profile"',
    'module="plantilla" action="view" pageName="Positions"',
    'module="plantilla" action="view" pageName="Position History"',
    'module="system" action="historyView" pageName="History"',
    'action="retirementView"',
    'action="exportDefaultsView"',
    'action="leaveEntitlementsView"',
  ]) {
    assert.ok(routes.includes(fragment), `missing gate: ${fragment}`);
  }
  assert.match(routes, /checks=\{\[\s*\{ module: "employees", action: "view" \},\s*\{ module: "contracts", action: "view" \},/);
});

test("AdminRoute follows the live account instead of a mount-only fetch", () => {
  const adminRoute = read("routes/adminroute.jsx");
  assert.match(adminRoute, /useAccount\(\)/);
  assert.doesNotMatch(adminRoute, /getMe\(\)/);
  assert.match(adminRoute, /account\.role !== "admin"/);
});

test("EmployeeProfile no longer keeps a stale local permission copy", () => {
  const profile = read("pages/EmployeeProfile.jsx");
  assert.doesNotMatch(profile, /myPermissions/);
  assert.doesNotMatch(profile, /getMe\(\)/);
  assert.match(profile, /usePermission\("employees", "createSuspension"\)/);
});
