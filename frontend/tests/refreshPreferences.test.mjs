import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_REFRESH_INTERVAL_MS,
  REFRESH_INTERVAL_OPTIONS,
  normalizeRefreshPreferences,
} from "../src/utils/refreshPreferences.js";

test("missing preferences use the documented defaults", () => {
  assert.deepEqual(normalizeRefreshPreferences(null), {
    theme: "light",
    autoRefreshEnabled: true,
    refreshIntervalMs: 60000,
  });
  assert.equal(DEFAULT_REFRESH_INTERVAL_MS, 60000);
});

test("the interval options match the settings dropdown", () => {
  assert.deepEqual(REFRESH_INTERVAL_OPTIONS, [
    { value: 30000, label: "30 seconds" },
    { value: 45000, label: "45 seconds" },
    { value: 60000, label: "60 seconds" },
    { value: 120000, label: "2 minutes" },
    { value: 300000, label: "5 minutes" },
  ]);
});

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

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

test("saved boolean and interval values are preserved", () => {
  assert.deepEqual(
    normalizeRefreshPreferences({
      theme: "blue",
      autoRefreshEnabled: false,
      refreshIntervalMs: 120000,
    }),
    {
      theme: "blue",
      autoRefreshEnabled: false,
      refreshIntervalMs: 120000,
    },
  );
});

test("every supported interval survives normalization", () => {
  for (const { value } of REFRESH_INTERVAL_OPTIONS) {
    assert.equal(
      normalizeRefreshPreferences({ refreshIntervalMs: value }).refreshIntervalMs,
      value,
    );
  }
});

test("invalid saved values fall back without discarding valid ones", () => {
  assert.deepEqual(
    normalizeRefreshPreferences({
      theme: "dark",
      autoRefreshEnabled: "no",
      refreshIntervalMs: 999,
    }),
    {
      theme: "light",
      autoRefreshEnabled: true,
      refreshIntervalMs: 60000,
    },
  );
  assert.deepEqual(
    normalizeRefreshPreferences({
      theme: "BLUE",
      autoRefreshEnabled: false,
      refreshIntervalMs: "30000",
    }),
    {
      theme: "blue",
      autoRefreshEnabled: false,
      refreshIntervalMs: 30000,
    },
  );
});
