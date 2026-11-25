import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

test("Appearance & Preferences exposes automatic refresh settings", () => {
  const source = read("../src/components/DisplaySettings.jsx");
  assert.match(source, /Automatic Data Refresh/);
  assert.match(source, /role="switch"/);
  assert.match(source, /aria-checked=\{autoRefreshEnabled\}/);
  assert.match(source, /setAutoRefreshEnabled/);
  assert.match(source, /<SelectDropdown/);
  assert.match(source, /REFRESH_INTERVAL_OPTIONS/);
  assert.match(source, /setRefreshIntervalMs/);
});

test("the settings panel shows refresh status and schedule", () => {
  const source = read("../src/components/DisplaySettings.jsx");
  for (const label of [
    "Automatic refresh:",
    "Refresh interval:",
    "Last successful sync:",
    "Next scheduled refresh:",
    "Disabled",
  ]) {
    assert.ok(source.includes(label), `${label} must be displayed`);
  }
  assert.match(source, /useRefresh\(\)/);
});

test("the new controls use existing design tokens", () => {
  const css = read("../src/styles/components/DisplaySettings.css");
  assert.match(css, /\.auto-refresh-toggle/);
  assert.match(css, /\.display-refresh-info/);
  assert.match(css, /var\(--primary-color\)/);
});
