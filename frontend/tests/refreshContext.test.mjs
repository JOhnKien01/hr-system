import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = readFileSync(
  fileURLToPath(new URL("../src/context/RefreshContext.jsx", import.meta.url)),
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

test("a refresh requested during a run waits and runs after it instead of being dropped", () => {
  assert.doesNotMatch(source, /if \(inFlightRef\.current\) return false/);
  assert.match(source, /chainRef\.current\.then\(/);
  assert.match(source, /const next = chainRef\.current\.then/);
});
