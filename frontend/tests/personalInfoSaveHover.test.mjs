import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const stylesPath = fileURLToPath(
  new URL("../src/styles/components/PersonalInfoForm.css", import.meta.url),
);
const styles = readFileSync(stylesPath, "utf8");

test("profile Save Changes buttons keep their normal appearance on hover", () => {
  const hoverStyle = styles.match(
    /\.info-card \.info-card-actions \.box-save-btn:hover:not\(:disabled\)\s*\{([^}]+)\}/,
  );

  assert.ok(hoverStyle, "profile Save Changes hover override exists");
  assert.match(hoverStyle[1], /background:\s*var\(--primary-color\)/);
  assert.match(hoverStyle[1], /border-color:\s*var\(--primary-color\)/);
  assert.match(hoverStyle[1], /color:\s*#fff/);
  assert.match(hoverStyle[1], /opacity:\s*1/);
});
