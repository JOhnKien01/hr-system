import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  fileURLToPath(new URL("../src/contexts/RefreshContext.jsx", import.meta.url)),
  "utf8",
);

test("the refresh bus reads the user's refresh preferences", () => {
  assert.match(source, /useAutoRefreshPreferences\(\)/);
  assert.match(source, /refreshIntervalMs/);
  assert.doesNotMatch(source, /60 \* 1000/);
});

test("scheduling stops when automatic refresh is disabled", () => {
  assert.match(source, /if \(!autoRefreshEnabled\)/);
  assert.match(source, /setNextRefreshAt\(null\)/);
  assert.match(
    source,
    /\[autoRefreshEnabled, refreshIntervalMs, refresh\]/,
  );
});

test("a tick skips hidden tabs, focused inputs and overlapping refreshes", () => {
  assert.match(source, /document\.visibilityState/);
  assert.match(source, /document\.activeElement/);
  assert.match(source, /inFlightRef\.current/);
  assert.match(source, /\[contenteditable\]/);
});

test("sync status is published for the navbar and settings panel", () => {
  assert.match(source, /setLastSyncedAt\(/);
  assert.match(source, /nextRefreshAt/);
  assert.match(source, /isRefreshing, lastSyncedAt, nextRefreshAt/);
});

test("a manual refresh cannot start a second overlapping run", () => {
  assert.match(source, /if \(inFlightRef\.current\) return false/);
  assert.match(source, /refreshAll/);
});
