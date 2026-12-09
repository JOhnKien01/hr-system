import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const styles = readFileSync(
  fileURLToPath(new URL("../src/styles/components/DatePicker.css", import.meta.url)),
  "utf8",
);

test("date roller spaces options evenly without changing picker dimensions", () => {
  const popup = styles.match(/\.date-picker-popup\s*\{([^}]*)\}/)[1];
  const columns = styles.match(/\.date-picker-columns\s*\{([^}]*)\}/)[1];
  const topArrow = styles.match(
    /\.date-picker-column > \.date-picker-arrow:first-child\s*\{([^}]*)\}/,
  )?.[1] ?? "";
  const bottomArrow = styles.match(
    /\.date-picker-column > \.date-picker-arrow:last-child\s*\{([^}]*)\}/,
  )?.[1] ?? "";
  const arrow = styles.match(/\.date-picker-arrow\s*\{([^}]*)\}/)[1];
  const highlight = styles.match(/\.date-picker-center-highlight\s*\{([^}]*)\}/)[1];
  const roller = styles.match(/\.date-picker-roller\s*\{([^}]*)\}/)[1];
  const button = styles.match(/\.date-picker-roller button\s*\{([^}]*)\}/)[1];
  const selected = styles.match(/\.date-picker-roller button\.selected\s*\{([^}]*)\}/)[1];

  assert.match(popup, /width:\s*260px/);
  assert.match(columns, /height:\s*148px/);
  assert.match(arrow, /flex:\s*0 0 25px/);
  assert.match(arrow, /justify-content:\s*center/);
  assert.match(topArrow, /padding-bottom:\s*8px/);
  assert.match(bottomArrow, /padding-top:\s*8px/);
  assert.match(roller, /padding:\s*0 7px/);
  assert.match(roller, /row-gap:\s*2px/);
  assert.match(highlight, /left:\s*7px/);
  assert.match(highlight, /right:\s*7px/);
  assert.match(button, /height:\s*28px/);
  assert.match(selected, /height:\s*36px/);
  assert.match(highlight, /height:\s*36px/);
});
