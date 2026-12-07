import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const addForm = readFileSync(
  fileURLToPath(new URL("../src/components/plantilla/Addform.jsx", import.meta.url)),
  "utf8",
);

test("the Date of Birth picker allows the entire date to be cleared", () => {
  const labelIndex = addForm.indexOf('label="Date of Birth"');
  assert.notEqual(labelIndex, -1, "Date of Birth picker exists");

  const pickerStart = addForm.lastIndexOf("<DatePicker", labelIndex);
  const pickerEnd = addForm.indexOf("/>", labelIndex);
  const pickerMarkup = addForm.slice(pickerStart, pickerEnd);

  assert.match(pickerMarkup, /\ballowClear\b/);
});
