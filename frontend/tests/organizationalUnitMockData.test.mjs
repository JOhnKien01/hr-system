import assert from "node:assert/strict";
import test from "node:test";

import {
  ALL_ORGANIZATIONAL_UNITS,
  ORGANIZATIONAL_UNITS,
  findOrganizationalUnit,
  summarizePlantillaItems,
} from "../src/data/organizationalUnitMockData.js";

const expectedUnits = [
  ["44.0000", "Cordillera Administrative Region (DOTr - CAR)", 27],
  ["45.0000", "Office of the Regional Director", 8],
  ["46.0000", "Finance and Administrative Division", 20],
  ["47.0000", "Technical Services Group", 24],
  ["48.0000", "Land Transportation Office - Region I", 35],
  [
    "49.0000",
    "Class C District Office, Lamut, Ifugao/Land Transportation Office - Region II",
    15,
  ],
  ["49.1000", "Class D District Office, Apayao", 8],
  ["50.0000", "Telecommunications Office - Region I", 10],
  ["51.0000", "Telecommunications Office - Region II", 3],
];

test("organizational units use the supplied codes, names, counts, and combined total", () => {
  assert.deepEqual(
    ORGANIZATIONAL_UNITS.map(({ code, name, totalPlantillaItems }) => [
      code,
      name,
      totalPlantillaItems,
    ]),
    expectedUnits,
  );
  assert.equal(
    ORGANIZATIONAL_UNITS.reduce(
      (total, unit) => total + unit.totalPlantillaItems,
      0,
    ),
    150,
  );
});

test("unit totals stay distinct from the number of loaded plantilla records", () => {
  const summaries = ORGANIZATIONAL_UNITS.map(summarizePlantillaItems);

  assert.deepEqual(
    summaries.map(({ totalPlantillaItems, loadedRecordCount }) => [
      totalPlantillaItems,
      loadedRecordCount,
    ]),
    [
      [27, 5],
      [8, 0],
      [20, 0],
      [24, 0],
      [35, 0],
      [15, 0],
      [8, 0],
      [10, 0],
      [3, 0],
    ],
  );
  assert.equal(summaries[0].occupied, 4);
  assert.equal(summaries[0].vacant, 1);
});

test("All Data combines every unit into one selection with the supplied total", () => {
  assert.equal(ALL_ORGANIZATIONAL_UNITS.code, "ALL");
  assert.equal(ALL_ORGANIZATIONAL_UNITS.name, "All Organizational Units");
  assert.equal(ALL_ORGANIZATIONAL_UNITS.sidebarLabel, "All Data");
  assert.equal(
    ALL_ORGANIZATIONAL_UNITS.sidebarSubtitle,
    "All Organizational Units Combined",
  );
  assert.equal(ALL_ORGANIZATIONAL_UNITS.unitCount, 9);
  assert.equal(ALL_ORGANIZATIONAL_UNITS.totalPlantillaItems, 150);
  assert.equal(findOrganizationalUnit("ALL"), ALL_ORGANIZATIONAL_UNITS);
  assert.equal(findOrganizationalUnit("44.0000").totalPlantillaItems, 27);
});

test("All Data aggregates loaded records without duplicates or fabrication", () => {
  const summary = summarizePlantillaItems(ALL_ORGANIZATIONAL_UNITS, {
    includeEmptyLevels: true,
  });
  const ids = ALL_ORGANIZATIONAL_UNITS.plantillaItems.map((item) => item.id);
  const loadedFromUnits = ORGANIZATIONAL_UNITS.reduce(
    (total, unit) => total + unit.plantillaItems.length,
    0,
  );

  assert.equal(new Set(ids).size, ids.length);
  assert.equal(summary.loadedRecordCount, loadedFromUnits);
  assert.equal(summary.loadedRecordCount, 5);
  assert.equal(summary.totalPlantillaItems, 150);
  assert.equal(summary.occupied, 4);
  assert.equal(summary.vacant, 1);
  assert.deepEqual(
    summary.levels.map(({ name, total }) => [name, total]),
    [
      ["Key", 0],
      ["Technical", 4],
      ["Support to Technical", 0],
      ["Administrative", 1],
    ],
  );
  assert.equal(summary.donutTotal, 150);
  assert.equal(summary.loadedNote, "5 of 150 records loaded");
});

test("individual unit summaries still describe only their own records", () => {
  const summary = summarizePlantillaItems(findOrganizationalUnit("44.0000"));

  assert.equal(summary.totalPlantillaItems, 27);
  assert.equal(summary.loadedRecordCount, 5);
  assert.equal(summary.levels.length, 2);
  assert.equal(summary.donutTotal, 5);
  assert.equal(summary.loadedNote, null);
  assert.equal(findOrganizationalUnit("45.0000").plantillaItems.length, 0);
});
