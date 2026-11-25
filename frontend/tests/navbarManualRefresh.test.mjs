import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

test("the refresh indicator is a real button with a click handler", () => {
  const source = read("../src/components/AutoRefreshIndicator.jsx");
  assert.match(source, /<button/);
  assert.match(source, /onClick=/);
  assert.match(source, /disabled=/);
  assert.match(source, /type="button"/);
  assert.doesNotMatch(source, /aria-hidden/);
});

test("the navbar performs one manual refresh and reports the result", () => {
  const navbar = read("../src/components/Navbar.jsx");
  assert.match(navbar, /useRefresh\(\)/);
  assert.match(navbar, /refreshAll/);
  assert.match(navbar, /showSuccess/);
  assert.match(navbar, /showError/);
  assert.match(navbar, /handleManualRefresh/);
  assert.match(navbar, /onClick=\{handleManualRefresh\}/);
  assert.doesNotMatch(navbar, /dashboard-refresh-status/);
});

test("the busy button shows a disabled cursor", () => {
  const css = read("../src/styles/components/AutoRefreshIndicator.css");
  assert.match(css, /:disabled/);
  assert.match(css, /cursor:\s*not-allowed/);
});
