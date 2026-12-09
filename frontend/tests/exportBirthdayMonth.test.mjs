import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const componentPath = fileURLToPath(
  new URL("../src/components/ui/ExportPreviewModal.jsx", import.meta.url),
);
const componentSource = readFileSync(componentPath, "utf8");
const dropdownPath = fileURLToPath(
  new URL("../src/components/ui/SelectDropdown.jsx", import.meta.url),
);
const dropdownSource = readFileSync(dropdownPath, "utf8");

test("birthday month picker is inside the expanded birthdays content", () => {
  assert.match(
    componentSource,
    /const hasBirthdayMonth =\s*section\.key === "birthdays" &&\s*Boolean\(onBirthdayMonthChange\);\s*const hasOrgUnitPicker =[\s\S]*?const hasExpandableContent =\s*hasChildren \|\| hasBirthdayMonth \|\| hasOrgUnitPicker;/,
  );
  assert.match(
    componentSource,
    /\{hasExpandableContent && \([\s\S]*?aria-expanded=\{expanded\}/,
  );

  const expandedContent = componentSource.match(
    /\{hasExpandableContent && expanded && \(\s*<div className="export-section-children">([\s\S]*?)\n\s*<\/div>\s*\)\}/,
  );

  assert.ok(expandedContent, "birthday section must have an expandable content panel");
  assert.match(expandedContent[1], /label="Birthday month/);
});

test("fixed birthday dropdown is positioned before the browser paints", () => {
  assert.match(
    dropdownSource,
    /import \{[^}]*useLayoutEffect[^}]*\} from "react";/,
  );
  assert.match(
    dropdownSource,
    /useLayoutEffect\(\(\) => \{\s*if \(!fixedPanel \|\| !open\)/,
  );
});

test("birthday month options are All and every month in order", () => {
  const picker = componentSource.match(
    /<SelectDropdown\s+key="birthday-month"[\s\S]*?\/>/,
  );

  assert.ok(picker, "the birthday month picker must exist");

  const allAt = picker[0].indexOf('label: "All"');
  const monthsAt = picker[0].indexOf("BIRTHDAY_MONTH_NAMES[month]");

  assert.ok(allAt > -1, "All comes first");
  assert.ok(monthsAt > allAt, "January through December come last");
  assert.ok(!picker[0].includes("Dashboard period (default)"), "default option removed");

  // "All" travels as its own value — never coerced into a month number.
  assert.match(picker[0], /optionValue === "all"/);
  assert.match(picker[0], /Number\(optionValue\)/);
});
