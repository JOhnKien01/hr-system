import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const styles = read("../src/styles/components/DatePicker.css");

test("unselected roller values use the black text token", () => {
  assert.match(
    styles,
    /\.date-picker-roller button\s*\{[^}]*color:\s*var\(--text-black\)/,
  );
});

test("unselected roller values do not fade or recolor on hover", () => {
  assert.doesNotMatch(
    styles,
    /\.date-picker-roller button:not\(\.selected\)\s*\{[^}]*opacity/,
  );
  assert.doesNotMatch(styles, /\.date-picker-roller button:hover\s*\{/);
  assert.doesNotMatch(
    styles,
    /\.date-picker-roller button:not\(\.selected\)[^{]*:hover\s*\{[^}]*(color|background)/,
  );
});

test("selected value is pure white in every interaction state", () => {
  assert.match(
    styles,
    /\.date-picker-roller button\.selected\s*\{[^}]*color:\s*#FFFFFF/i,
  );
  const stateRule = styles.match(
    /\.date-picker-roller button\.selected:hover[^}]*\{[^}]*color:\s*#FFFFFF[^}]*\}/i,
  );
  assert.ok(stateRule, "state rule must set #FFFFFF");
  for (const state of [":hover", ":focus", ":active"]) {
    assert.ok(
      stateRule[0].includes(`.date-picker-roller button.selected${state}`),
      `selected${state} must set #FFFFFF`,
    );
  }
  assert.doesNotMatch(stateRule[0], /font-size/);
  assert.match(
    styles,
    /\.date-picker-center-highlight\s*\{[^}]*background:\s*var\(--primary-color\)/,
  );
});

