import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

const ruleContaining = (css, selector) => {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `${selector} exists`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open, close);
};

test("employee toolbar controls and dropdowns render uppercase", () => {
  const css = read("../src/styles/components/EmployeeToolbar.css");
  for (const selector of [
    ".employees-toolbar-wrapper .filter-dropdown-trigger",
    ".employees-toolbar-wrapper .filter-dropdown-option",
    ".employees-toolbar-wrapper .employees-filters-btn",
    ".employees-toolbar-wrapper .employees-advanced-option",
  ]) {
    assert.match(ruleContaining(css, selector), /text-transform:\s*uppercase/);
  }
});

test("contract toolbar controls and dropdowns render uppercase", () => {
  const css = read("../src/styles/components/ContractServiceToolbar.css");
  for (const selector of [
    ".contract-service-toolbar-wrapper .filter-dropdown-trigger",
    ".contract-service-toolbar-wrapper .filter-dropdown-option",
    ".contract-service-toolbar-wrapper .employees-filters-btn",
    ".contract-service-toolbar-wrapper .employees-advanced-option",
  ]) {
    assert.match(ruleContaining(css, selector), /text-transform:\s*uppercase/);
  }
});

test("both stats rows render uppercase", () => {
  assert.match(
    ruleContaining(read("../src/styles/pages/Employees.css"), ".employees-stats-row"),
    /text-transform:\s*uppercase/,
  );
  assert.match(
    ruleContaining(read("../src/styles/pages/ContractofService.css"), ".contract-service-stats-row"),
    /text-transform:\s*uppercase/,
  );
});
