import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import test from "node:test";

const read = (relativePath) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");

const component = read("../src/components/ServiceRecordTable.jsx");
const styles = read("../src/styles/components/ServiceRecordTable.css");

test("the Promotion cause is rendered as a badge in the Date / Cause column", () => {
  assert.match(component, /TrendingUp/);
  assert.match(
    component,
    /String\(record\?\.separation_cause \|\| ""\)\.trim\(\)\.toLowerCase\(\) === "promotion"/,
  );

  const start = component.indexOf("const formatSeparationDisplay");
  const end = component.indexOf("const formatSalary", start);
  const code = component.slice(start, end);

  assert.match(code, /if \(isPromotionCause\(record\)\)/);
  assert.match(code, /<span className="service-promotion-remark" title="Promotion">/);
  assert.match(code, /<TrendingUp size=\{11\} \/>/);
  assert.match(code, /Promotion/);
  assert.ok(
    code.indexOf("Original Appointment") < code.indexOf("if (isPromotionCause"),
    "the protected Original Appointment badge still takes precedence",
  );
  assert.ok(
    code.indexOf("if (isPromotionCause") < code.indexOf("return renderValue(record.separation_cause)"),
    "a Promotion cause no longer falls through to plain text",
  );
});

test("the Promotion badge shares the Original Appointment pill styling with its own colour", () => {
  assert.match(styles, /\.service-oa-remark,\s*\n\s*\.service-promotion-remark \{/);
  assert.match(
    styles,
    /\.service-promotion-remark \{\s*\n\s*background: var\(--success-bg\);\s*\n\s*color: var\(--success-color\);/,
  );
});
