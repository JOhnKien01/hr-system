import test from "node:test";
import assert from "node:assert/strict";

import {
  filterEmployees,
  previewSignature,
  selectionSummary,
  toggleAllFiltered,
  toggleEmployee,
} from "../src/utils/employeeSelection.js";

const EMPLOYEES = [
  {
    employee_id: 2843,
    first_name: "Juan",
    middle_name: "Santos",
    last_name: "Dela Cruz",
    full_name: "Juan Santos Dela Cruz",
    plantilla_item_no: "OSEC-DOTrB-ENG2-66-2017",
  },
  {
    employee_id: 2844,
    first_name: "Ana",
    last_name: "Reyes",
    full_name: "Ana Reyes",
    plantilla_item_no: "OSEC-DOTrB-ENG3-67-2017",
  },
  {
    employee_id: 2845,
    first_name: "Luis",
    last_name: "Cruz",
    full_name: "Luis Cruz",
    plantilla_item_no: "OSEC-DOTrB-ENG1-68-2017",
  },
];

test("the search matches the full name, the parts and the item number", () => {
  assert.equal(filterEmployees(EMPLOYEES, "juan").length, 1);
  assert.equal(filterEmployees(EMPLOYEES, "juan santos").length, 1);
  assert.equal(filterEmployees(EMPLOYEES, "dela cruz").length, 1);
  assert.equal(filterEmployees(EMPLOYEES, "ana reyes").length, 1);
  assert.equal(filterEmployees(EMPLOYEES, "OSEC-DOTrB-ENG2").length, 1);
  assert.equal(filterEmployees(EMPLOYEES, "cruz").length, 2);
  assert.equal(filterEmployees(EMPLOYEES, "").length, EMPLOYEES.length);
  assert.equal(filterEmployees(EMPLOYEES, "  JUAN  ").length, 1);
  assert.equal(filterEmployees(EMPLOYEES, "nobody").length, 0);
});

test("the employee id is not searched", () => {
  // The picker shows the item number, so that is what the search matches.
  assert.equal(filterEmployees(EMPLOYEES, "2844").length, 0);
  assert.equal(filterEmployees(EMPLOYEES, "2843").length, 0);
});

test("an employee can be picked and unpicked without losing the others", () => {
  let selected = toggleEmployee([], 2843);
  assert.deepEqual(selected, [2843]);

  selected = toggleEmployee(selected, 2844);
  assert.deepEqual(selected, [2843, 2844]);

  selected = toggleEmployee(selected, 2843);
  assert.deepEqual(selected, [2844]);
});

test("Select All applies to the filtered results only", () => {
  // 2843 and 2844 are already picked; the filter shows 2844 and 2845.
  const selected = [2843, 2844];

  const all = toggleAllFiltered(selected, [2844, 2845], true);
  assert.deepEqual(all.sort(), [2843, 2844, 2845]);

  // Clearing the filter's results keeps the ones outside the filter.
  const cleared = toggleAllFiltered(selected, [2844, 2845], false);
  assert.deepEqual(cleared, [2843]);
});

test("Select All on an empty filter changes nothing", () => {
  assert.deepEqual(toggleAllFiltered([2843], [], true), [2843]);
  assert.deepEqual(toggleAllFiltered([2843], [], false), [2843]);
});

test("the summary counts the selected employees of the dataset", () => {
  const summary = selectionSummary([2843, 2844], EMPLOYEES);

  assert.equal(summary.selected, 2);
  assert.equal(summary.total, 3);
  assert.equal(summary.label, "2 of 3 employees selected");

  // A selection of an employee that is no longer in scope is not counted.
  assert.equal(selectionSummary([2843, 9999], EMPLOYEES).selected, 1);
  assert.equal(selectionSummary([], EMPLOYEES).label, "0 of 3 employees selected");
});

test("the preview key changes with the data, not with the list's identity", () => {
  // A background refresh returns the same records as new objects.
  const refetched = EMPLOYEES.map((employee) => ({ ...employee }));

  assert.equal(
    previewSignature("full", EMPLOYEES),
    previewSignature("full", refetched),
    "the same data must keep the same preview key",
  );

  // A different selection is a different document.
  assert.notEqual(
    previewSignature("full", EMPLOYEES),
    previewSignature("full", EMPLOYEES.slice(0, 2)),
  );

  // A different category is a different document too.
  assert.notEqual(
    previewSignature("full", EMPLOYEES),
    previewSignature("core", EMPLOYEES),
  );

  // An edited record is a different document.
  const edited = EMPLOYEES.map((employee) => ({ ...employee }));
  edited[0].position_title = "Administrative Officer";
  assert.notEqual(
    previewSignature("full", EMPLOYEES),
    previewSignature("full", edited),
  );
});
