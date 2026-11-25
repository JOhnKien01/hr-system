import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const pageSource = fs.readFileSync(
  path.resolve(testDirectory, "../src/pages/ServiceRecord.jsx"),
  "utf8",
);

const loaderStart = pageSource.indexOf("const loadRecords = useCallback");
const loaderEnd = pageSource.indexOf("}, []);", loaderStart);
const loaderSource = pageSource.slice(loaderStart, loaderEnd);
const firstLoadStart = loaderSource.indexOf("if (firstLoad) {");

test("a repeat load for the same employee keeps the rows on screen", () => {
  assert.match(loaderSource, /const firstLoad = requestedEmployeeIdRef\.current !== id;/);
  const firstLoadBlock = loaderSource.slice(firstLoadStart, loaderSource.indexOf("setError(null)"));

  assert.match(firstLoadBlock, /setRecords\(\[\]\)/);
  assert.match(firstLoadBlock, /setLoading\(true\)/);
  // Nothing before the first-load branch may turn on the loading state.
  assert.doesNotMatch(loaderSource.slice(0, firstLoadStart), /setLoading\(true\)/);
  assert.match(loaderSource, /if \(firstLoad && requestedEmployeeIdRef\.current === id\) setLoading\(false\)/);
});

test("the loading placeholder only replaces the table when there is nothing to show", () => {
  assert.match(pageSource, /\{loading && records\.length === 0 \? \(/);
  assert.doesNotMatch(pageSource, /\{loading \? \(/);
  assert.match(pageSource, /<ServiceRecordTable\s/);
});

test("a failed background refresh keeps the last known rows instead of showing an error", () => {
  assert.match(loaderSource, /if \(firstLoad\) setError\(err\.message\);/);
  assert.doesNotMatch(loaderSource, /\}\s*catch \(err\) \{\s*setError\(err\.message\)/);
});

test("a response for an employee who is no longer selected is discarded", () => {
  assert.match(loaderSource, /if \(requestedEmployeeIdRef\.current !== id\) return;/);
  assert.match(pageSource, /\[employeeId, refreshKey, loadRecords, loadSeparation, loadSuspensionStatuses\]/);
  assert.match(pageSource, /loadRecords\(employeeId\);/);
});
