import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { buildPermissionPages, filterPermissionPages } from "../src/utils/permissionPages.js";

const require = createRequire(import.meta.url);
const { MODULES, defaultPermissions } = require("../../backend/utils/permissions.js");

const labels = {
  view: "View",
  serviceRecordsVoid: "Void Service Records",
  edit: "Edit",
};

test("Dashboard is its own page with its own permission", () => {
  const pages = buildPermissionPages(MODULES);
  const dashboard = pages.find((page) => page.moduleKey === "dashboard");
  assert.ok(dashboard, "dashboard page exists");
  assert.equal(dashboard.label, "Dashboard");
  assert.deepEqual(dashboard.actions, ["view"]);

  const matches = filterPermissionPages(pages, "Dashboard", (a) => labels[a] || a);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].moduleKey, "dashboard");
  assert.deepEqual(matches[0].matchedActions, ["view"]);
});

test("searching a page name returns every action on that page", () => {
  const pages = buildPermissionPages(MODULES);
  const matches = filterPermissionPages(pages, "Personnel Actions", (a) => labels[a] || a);
  const employeeActions = matches.find(
    (page) => page.moduleKey === "employees" && page.label === "Personnel Actions"
  );
  assert.ok(employeeActions, "Personnel Actions page found");
  assert.deepEqual(employeeActions.matchedActions, [
    "promote",
    "stepIncrement",
    "createSuspension",
    "updateSuspension",
    "removeSuspension",
    "deleteSuspension",
  ]);
});

test("searching a permission name keeps the page but only matching rows", () => {
  const pages = buildPermissionPages(MODULES);
  const matches = filterPermissionPages(pages, "Void", (a) => labels[a] || a);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].moduleKey, "employees");
  assert.equal(matches[0].label, "Service Records");
  assert.deepEqual(matches[0].matchedActions, ["serviceRecordsVoid"]);
});

test("empty search returns all pages with all actions", () => {
  const pages = buildPermissionPages(MODULES);
  const matches = filterPermissionPages(pages, "  ", (a) => labels[a] || a);
  assert.equal(matches.length, pages.length);
  for (const page of matches) {
    assert.deepEqual(page.matchedActions, page.actions);
  }
});

test("Dashboard permission is granted by default for both roles", () => {
  assert.equal(defaultPermissions("user").dashboard.view, true);
  assert.equal(defaultPermissions("admin").dashboard.view, true);
  assert.equal(defaultPermissions("user").employees.view, true);
});
