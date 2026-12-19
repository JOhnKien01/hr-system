import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { isPermissionError } from "../src/utils/permissionError.js";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

const loadState = read("components/ui/LoadStateMessage.jsx");
const accessDenied = read("components/ui/AccessDenied.jsx");
const css = read("styles/components/AccessDenied.css");

test("permission errors are detected in Error objects and plain strings", () => {
  assert.equal(isPermissionError("You do not have permission to perform this action."), true);
  assert.equal(isPermissionError(new Error("Only an administrator can perform this action.")), true);
  assert.equal(isPermissionError("Admin access required."), true);
  assert.equal(isPermissionError({ status: 403, message: "You do not have permission." }), true);
  assert.equal(
    isPermissionError({ status: 403, message: "This Service Record entry is linked to an existing suspension." }),
    false,
  );
  assert.equal(isPermissionError("Server error: 500"), false);
  assert.equal(isPermissionError(null), false);
});

test("LoadStateMessage shows the AccessDenied notice for 403 permission errors", () => {
  assert.match(loadState, /import AccessDenied from "\.\/AccessDenied"/);
  assert.match(loadState, /isPermissionError\(detail\)/);
  assert.match(loadState, /<AccessDenied\s+pageName=/);
  assert.match(read("pages/History.jsx"), /pageName="History"/);
});

test("AccessDenied names the page and points the user to the Administrator", () => {
  assert.match(accessDenied, /Access to \{name\} is disabled/);
  assert.match(accessDenied, /Your Administrator has turned off your permission/);
  assert.match(accessDenied, /Roles &amp; Permissions/);
  assert.match(css, /\.access-denied-card\s*\{/);
  assert.match(css, /\.access-denied-icon\s*\{/);
});

test("permission-gated settings pages use the AccessDenied notice on load failure", () => {
  for (const [file, pageName] of [
    ["SettingsRetirement.jsx", "Retirement & Archiving"],
    ["SettingsAutoFill.jsx", "Export Auto Fill"],
    ["SettingsLeaveEntitlements.jsx", "Leave Entitlements"],
  ]) {
    const source = read(`pages/${file}`);
    assert.match(source, /isPermissionError\(error\)/);
    assert.match(source, new RegExp(`<AccessDenied pageName="${pageName}"`));
  }
});
