import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const picker = read("../src/components/ui/DatePicker.jsx");

test("DatePicker has an opt-in icon swap prop", () => {
  assert.match(picker, /showClearIcon\s*=\s*false/);
});

test("a filled date swaps the calendar icon for a clear icon", () => {
  assert.match(picker, /inputValue\s*\?\s*\(/);
  assert.match(picker, /event\.stopPropagation\(\)/);
  assert.match(picker, /clearDate\(\)/);
  assert.match(picker, /<X size=\{18\}\s*\/>/);
  assert.match(picker, /<CalendarDays size=\{18\}\s*\/>/);
});

test("the old side clear button is suppressed when the icon is swapped", () => {
  assert.match(picker, /allowClear\s*&&\s*!showClearIcon\s*&&\s*inputValue/);
});

test("all three Date of Birth pickers opt into the clear icon", () => {
  for (const file of [
    "../src/components/plantilla/Addform.jsx",
    "../src/components/contracts/ContractServiceAddForm.jsx",
    "../src/components/employees/PersonalInfoForm.jsx",
  ]) {
    assert.match(read(file), /\bshowClearIcon\b/, `${file} must opt in`);
  }
});
