import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const styles = read("../src/styles/components/DatePicker.css");

test("the clear-icon date field compacts its text without truncating it", () => {
  const rule = styles.match(
    /\.date-picker-field:has\(\.date-picker-icon\[aria-label="Clear date"\]\) \.date-picker-input\s*\{([^}]*)\}/,
  );
  assert.ok(rule, "clear-icon date rule exists");
  assert.match(rule[1], /font-size:\s*13px/);
  assert.match(rule[1], /letter-spacing:\s*-0\.2px/);
  assert.doesNotMatch(rule[1], /text-overflow|overflow/);
});

test("the base date input keeps its reserved icon padding and no truncation", () => {
  const input = styles.match(/\.date-picker-input\s*\{([^}]*)\}/)[1];
  assert.match(input, /padding:\s*20px 48px 8px 14px/);
  assert.doesNotMatch(input, /text-overflow|overflow/);
});
