import test from "node:test";
import assert from "node:assert/strict";

import {
  buildExportCategories,
} from "../src/utils/exportCategories.js";

const build = (overrides = {}) =>
  buildExportCategories({
    scopeNote: "48 active employees",
    serviceRecordAvailable: true,
    leaveRecordAvailable: true,
    ...overrides,
  });

test("the export menu has exactly four categories", () => {
  const categories = build();

  assert.deepEqual(
    categories.map((category) => category.id),
    ["core", "full", "service", "leave"],
  );
  assert.deepEqual(
    categories.map((category) => category.label),
    [
      "Summary of Plantilla Employee",
      "Full Plantilla Employee Data",
      "Service Records",
      "Leave Records",
    ],
  );
});

test("every category describes itself and lists its supported formats", () => {
  for (const category of build()) {
    assert.ok(category.description, `${category.id} needs a description`);
    assert.deepEqual(
      category.items.map((item) => item.label),
      ["PDF", "XLSX"],
      `${category.id} lists the formats it supports`,
    );
    for (const item of category.items) {
      assert.ok(item.hint, `${category.id} ${item.label} needs a hint`);
    }
  }
});

test("the descriptions carry the real employee count", () => {
  const categories = build({ scopeNote: "12 of 48 active employees" });

  assert.equal(
    categories[0].description,
    "Compact roster of the 12 of 48 active employees",
  );
  assert.equal(
    categories[1].description,
    "Every available field of the 12 of 48 active employees",
  );
});

test("Service Records cover every employee in scope", () => {
  const available = build({ serviceRecordAvailable: true });
  assert.equal(available[2].disabled, false);
  assert.equal(
    available[2].description,
    "Official Service Record form for each employee in scope",
  );

  const unavailable = build({ serviceRecordAvailable: false });
  assert.equal(unavailable[2].disabled, true);
  assert.match(unavailable[2].description, /No employees in scope/);
});

test("Leave Records sit below Service Records and cover the whole scope", () => {
  const available = build({ leaveRecordAvailable: true });
  assert.equal(available[3].disabled, false);
  assert.equal(
    available[3].description,
    "Official Leave Record form for each employee in scope",
  );

  const unavailable = build({ leaveRecordAvailable: false });
  assert.equal(unavailable[3].disabled, true);
  assert.match(unavailable[3].description, /No employees in scope/);
});

test("the menu offers no formats of its own — the preview card does", () => {
  // The categories carry their formats so the preview card can offer them,
  // but the menu itself only renders the category rows.
  for (const category of build()) {
    assert.ok(Array.isArray(category.items), `${category.id} keeps its formats`);
  }
});
