import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  fileURLToPath(new URL("../src/contexts/RefreshContext.jsx", import.meta.url)),
  "utf8",
);

test("the refresh bus no longer schedules automatic ticks", () => {
  assert.doesNotMatch(source, /setInterval/);
  assert.doesNotMatch(source, /autoRefreshEnabled/);
  assert.doesNotMatch(source, /refreshIntervalMs/);
});

test("the refresh bus keeps the manual refresh API", () => {
  assert.match(source, /useAutoRefreshPreferences\(\)/);
  assert.match(source, /lastSyncedAt/);
  assert.match(source, /isRefreshing/);
  assert.match(source, /refreshAll/);
});

test("a manual refresh cannot start a second overlapping run", () => {
  assert.match(source, /if \(inFlightRef\.current\) return false/);
  assert.match(source, /refreshAll/);
});
