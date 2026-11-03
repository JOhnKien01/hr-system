import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const stylesPath = fileURLToPath(
  new URL("../src/styles/components/PersonalInfoForm.css", import.meta.url),
);
const styles = readFileSync(stylesPath, "utf8");

test("selected Female option and icon use red", () => {
  const femaleOption = styles.match(
    /\.personal-info-edit \.sex-toggle-track\[data-selected="female"\] \.sex-toggle-female\s*\{([^}]+)\}/,
  );
  const femaleIcon = styles.match(
    /\.personal-info-edit \.sex-toggle-track\[data-selected="female"\] \.sex-toggle-thumb-icon\s*\{([^}]+)\}/,
  );

  assert.ok(femaleOption, "selected Female option style exists");
  assert.match(femaleOption[1], /background:\s*#c62828/);
  assert.ok(femaleIcon, "selected Female thumb icon style exists");
  assert.match(femaleIcon[1], /color:\s*#c62828/);
});
