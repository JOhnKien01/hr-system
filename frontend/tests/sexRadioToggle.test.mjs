import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const sexRadio = readFileSync(
  fileURLToPath(new URL("../src/components/ui/SexRadio.jsx", import.meta.url)),
  "utf8",
);

test("clicking the selected sex option clears it", () => {
  assert.match(
    sexRadio,
    /onClick=\{\(\) => onSelect\(name, value === "Male" \? "" : "Male"\)\}/,
    "Male re-click sends an empty value",
  );
  assert.match(
    sexRadio,
    /onClick=\{\(\) => onSelect\(name, value === "Female" \? "" : "Female"\)\}/,
    "Female re-click sends an empty value",
  );
});
