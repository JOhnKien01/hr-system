import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const tableSource = source("../src/components/service-records/ServiceRecordTable.jsx");
const stylesSource = source("../src/styles/components/ServiceRecordTable.css");

const separationDisplay = (() => {
  const start = tableSource.indexOf("const formatSeparationDisplay");
  const end = tableSource.indexOf("const formatSalary", start);
  return tableSource.slice(start, end);
})();

test("the Date/Cause cell shows a Promotion badge for a promoted row", () => {
  assert.match(separationDisplay, /!record\.date_to && isPromotionRecord\(record\)/);
  assert.match(tableSource, /personnel_action_type \|\| ""\)\.toUpperCase\(\) === "PROMOTION"/);
  assert.match(separationDisplay, /className="service-promotion-remark"/);
  assert.match(separationDisplay, /<TrendingUp size=\{12\}/);
  assert.match(separationDisplay, /\r?\n\s+Promotion\r?\n/);
});

test("a row closed by a promotion also uses the badge", () => {
  assert.match(separationDisplay, /cause\.toLowerCase\(\) === "promotion"/);
});

test("the Original Appointment badge still takes precedence", () => {
  assert.ok(
    separationDisplay.indexOf("is_original_appointment") <
      separationDisplay.indexOf('cause.toLowerCase() === "promotion"'),
    "the OA branch is checked before the promotion branch",
  );
  assert.match(separationDisplay, /return renderValue\(cause\)/);
});

test("the promotion badge has its own success-coloured pill style", () => {
  const start = stylesSource.indexOf(".service-promotion-remark");
  assert.ok(start > -1, "the badge has a scoped CSS rule");
  const rule = stylesSource.slice(start, stylesSource.indexOf("}", start));
  assert.match(rule, /background: var\(--success-bg\)/);
  assert.match(rule, /color: var\(--success-color\)/);
  assert.match(rule, /border-radius: 999px/);
});
