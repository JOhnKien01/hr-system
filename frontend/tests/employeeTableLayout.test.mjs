import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const component = read("../src/components/employees/EmployeeTable.jsx");
const styles = read("../src/styles/pages/Employees.css");

const styleRule = (selector, stylesheet = styles) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return stylesheet.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
};

test("active employee table defines only columns rendered by its header and rows", () => {
  assert.match(
    component,
    /<table className=\{\(isArchive \|\| isTrash \? "employees-table" : "employees-table employee-list-table"\) \+ \(selectedIds\?\.size \? " has-selection" : ""\)\}>/,
  );
  assert.doesNotMatch(component, /!isArchive && !isTrash && <col className="col-date"\s*\/>/);
  assert.match(component, /\{\(isArchive \|\| isTrash\) && showStateDate && <col className="col-archived"\s*\/>\}/);
  assert.match(component, /<col className="col-action"\s*\/>/);
  assert.match(component, /<thead>[\s\S]*?<tbody>/);
});

test("active employee table fills its container with proportional columns and compact actions", () => {
  const table = styleRule(".employees-table");
  assert.match(table, /width:\s*100%/);
  assert.match(table, /table-layout:\s*fixed/);

  // The widths leave room for the fixed 72px Tags column.
  const widths = {
    ".employee-list-table colgroup .col-select": "60px",
    ".employee-list-table colgroup .col-name": "134px",
    ".employee-list-table colgroup .col-plantilla": "112px",
    ".employee-list-table colgroup .col-position": "140px",
    ".employee-list-table colgroup .col-opunit": "104px",
    ".employee-list-table colgroup .col-place": "118px",
    ".employee-list-table colgroup .col-sex": "50px",
    ".employee-list-table colgroup .col-status": "60px",
    ".employee-list-table colgroup .col-tags": "72px",
    ".employee-list-table colgroup .col-action": "50px",
  };

  for (const [selector, width] of Object.entries(widths)) {
    assert.match(styleRule(selector), new RegExp(`width:\\s*${width.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  }

  const actionCell = styleRule(".employees-table.employee-list-table .employee-action-cell");
  assert.match(actionCell, /text-align:\s*center/);
  assert.match(actionCell, /vertical-align:\s*middle/);
  assert.match(actionCell, /padding-left:\s*4px/);
  assert.match(actionCell, /padding-right:\s*4px/);
});

test("active employee table scrolls horizontally only when its responsive minimum width is needed", () => {
  assert.match(
    styles,
    /\.employees-table-container:not\(\.archive-employees-container\):not\(\.trash-employees-container\)\s+\.employees-table-wrapper\s*\{[^}]*overflow-x:\s*auto/,
  );
  assert.match(
    styles,
    /@media \(max-width:\s*900px\)[\s\S]*?\.employees-table\.employee-list-table\s*\{[^}]*min-width:\s*900px/,
  );
});
