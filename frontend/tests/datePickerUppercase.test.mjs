import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const styles = read("../src/styles/components/DatePicker.css");

test("date picker input renders the selected date in uppercase", () => {
  assert.match(
    styles,
    /\.date-picker-input\s*\{[^}]*text-transform:\s*uppercase/,
  );
});

test("date picker month names render in uppercase", () => {
  assert.match(
    styles,
    /\.date-picker-roller button\s*\{[^}]*text-transform:\s*uppercase/,
  );
});

test("date picker actions render in uppercase", () => {
  for (const selector of [
    "date-picker-today",
    "date-picker-cancel",
    "date-picker-done",
  ]) {
    assert.match(
      styles,
      new RegExp(`\\.${selector}\\s*\\{[^}]*text-transform:\\s*uppercase`),
      `${selector} should render uppercase`,
    );
  }
});
