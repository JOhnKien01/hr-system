import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const componentPath = fileURLToPath(
  new URL("../src/components/ui/FormFields.jsx", import.meta.url),
);
const componentSource = readFileSync(componentPath, "utf8");

test("dropdown chevron is hidden after an option is selected", () => {
  assert.match(componentSource, /\{showChevron && !query && \(/);
});
