import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { normalizeRefreshPreferences } from "../src/utils/refreshPreferences.js";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

test("missing preferences use the documented default theme", () => {
  assert.deepEqual(normalizeRefreshPreferences(null), { theme: "light", emailNotifications: true });
});

test("one context owns all user preferences", () => {
  const source = read("../src/context/ThemeContext.jsx");
  assert.match(source, /normalizeRefreshPreferences/);
  assert.match(source, /updatePreferences\(preferences\)/);
  const hook = read("../src/hooks/useAutoRefreshPreferences.js");
  assert.match(hook, /useAutoRefreshPreferences/);
});

test("the refresh bus sits below the preferences provider", () => {
  const app = read("../src/App.jsx");
  assert.match(app, /<ThemeProvider>[\s\S]*<RefreshProvider>/);
  const layout = read("../src/layout/mainlayout.jsx");
  assert.doesNotMatch(layout, /<ThemeProvider>/);
});

test("saved theme values are preserved and invalid ones fall back", () => {
  assert.deepEqual(normalizeRefreshPreferences({ theme: "blue" }), { theme: "blue", emailNotifications: true });
  assert.deepEqual(normalizeRefreshPreferences({ theme: "dark" }), { theme: "dark", emailNotifications: true });
  assert.deepEqual(normalizeRefreshPreferences({ theme: "DARK" }), { theme: "dark", emailNotifications: true });
  assert.deepEqual(normalizeRefreshPreferences({ theme: "midnight" }), { theme: "light", emailNotifications: true });
  assert.deepEqual(normalizeRefreshPreferences({ theme: "BLUE" }), { theme: "blue", emailNotifications: true });
});
