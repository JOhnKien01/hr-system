import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const component = readFileSync(
  fileURLToPath(new URL("../src/components/dashboard/BirthdayCalendar.jsx", import.meta.url)),
  "utf8",
);
const styles = readFileSync(
  fileURLToPath(new URL("../src/styles/components/BirthdayCalendar.css", import.meta.url)),
  "utf8",
);

test("birthday sidebar entries use one line with name and date columns", () => {
  const birthdayRow = styles.match(/\.bday-li-info\s*\{([^}]*)\}/)?.[1] ?? "";
  const todayRow = styles.match(/\.bday-today-person\s*\{([^}]*)\}/)?.[1] ?? "";
  const todayName = styles.match(/\.bday-today-person strong\s*\{([^}]*)\}/)?.[1] ?? "";

  assert.match(birthdayRow, /display:\s*grid/);
  assert.match(birthdayRow, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
  assert.match(birthdayRow, /flex:\s*1 1 auto/);
  assert.match(todayRow, /display:\s*grid/);
  assert.match(todayRow, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
  assert.match(todayName, /white-space:\s*nowrap/);
  assert.match(todayName, /text-overflow:\s*ellipsis/);
});

test("selected-day entries show the birthday date instead of the employee position", () => {
  const selectedDayRows =
    component.match(/selectedItems\.map\(\(\{[^}]*\}\) => \(\s*<li[\s\S]*?<\/li>/)?.[0] ?? "";

  assert.match(selectedDayRows, /employee\.name/);
  assert.match(selectedDayRows, /MONTHS\[bd\.month\]/);
  assert.match(selectedDayRows, /bd\.day/);
  assert.doesNotMatch(selectedDayRows, /employee\.position/);
});
