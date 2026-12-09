import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const datePicker = readFileSync(
  fileURLToPath(new URL("../src/components/ui/DatePicker.jsx", import.meta.url)),
  "utf8",
);

function section(startMarker, endMarker) {
  const start = datePicker.indexOf(startMarker);
  const end = datePicker.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, `Missing section: ${startMarker}`);
  assert.notEqual(end, -1, `Missing section end: ${endMarker}`);
  return datePicker.slice(start, end);
}

function loadDateParser() {
  const daysInMonth = datePicker.match(/function daysInMonth\(year, month\) \{[\s\S]*?\n\}/)?.[0];
  const parseDate = datePicker.match(/function parseDate\(value\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(daysInMonth, "DatePicker month-length helper exists");
  assert.ok(parseDate, "DatePicker parser exists");
  return new Function(`${daysInMonth}\nreturn (${parseDate});`)();
}

test("partial year edits are not auto-completed as valid dates", () => {
  const parseDate = loadDateParser();

  assert.equal(parseDate("February 1, 20"), null);
  assert.equal(parseDate("February 1, 202"), null);
  assert.equal(parseDate("February 1,"), null);
  assert.equal(parseDate("February 1, 2020").getFullYear(), 2020);
});

test("an empty controlled value clears the selected date instead of selecting the default", () => {
  const syncEffect = datePicker.match(
    /useEffect\(\(\) => \{\s*const newDate = parseDate\(value\);[\s\S]*?\}, \[value, allowClear\]\);/,
  )?.[0];

  assert.ok(syncEffect, "controlled value synchronization effect exists");
  assert.match(
    syncEffect,
    /setSelectedDate\(\s*allowClear \|\| userClearedDateRef\.current \? null : defaultDate\s*\)/,
  );
});

test("clearing the input removes the selected and header dates and emits an empty value", () => {
  const inputChange = section(
    "const clearDate =",
    "const handleHeaderDateChange =",
  );

  assert.match(inputChange, /setSelectedDate\(null\)/);
  assert.match(inputChange, /setHeaderDateValue\(""\)/);
  assert.match(inputChange, /emitChange\(null\)/);
});

test("Backspace and Delete edit one character at a time without a whole-date key handler", () => {
  const mainInput = datePicker.match(
    /<input[\s\S]*?id=\{inputId\}[\s\S]*?\/>/,
  )?.[0];

  assert.ok(mainInput, "main date input exists");
  assert.doesNotMatch(mainInput, /onKeyDown=/);
  assert.doesNotMatch(datePicker, /const handleInputKeyDown =/);
  assert.match(datePicker, /setSelectedDate\(null\);\s*setHeaderDateValue\(""\);/);
});

test("Done commits an empty selection without formatting a stale date", () => {
  const doneHandler = section("const handleDone =", "const handleCancel =");
  const doneButton = datePicker.match(
    /className="date-picker-done"[\s\S]*?onClick=\{([^}]+)\}/,
  )?.[1];

  assert.match(doneHandler, /selectedDate\s*\?\s*formatDate\(selectedDate\)\s*:\s*""/);
  assert.match(doneHandler, /emitChange\(selectedDate\)/);
  assert.equal(doneButton, "handleDone");
});

test("Cancel restores the date saved when the picker was opened", () => {
  const cancelHandler = section("const handleCancel =", "/*");
  const cancelButton = datePicker.match(
    /className="date-picker-cancel"[\s\S]*?onClick=\{([^}]+)\}/,
  )?.[1];

  assert.match(datePicker, /pickerStartDateRef/);
  assert.match(cancelHandler, /pickerStartDateRef\.current/);
  assert.match(cancelHandler, /emitChange\(restoredDate\)/);
  assert.equal(cancelButton, "handleCancel");
});

test("an empty date has no highlighted month, day, or year", () => {
  assert.match(datePicker, /const displayDate = selectedDate \?\? defaultDate/);
  assert.equal([...datePicker.matchAll(/selectedDate && index === 1/g)].length, 3);
});
