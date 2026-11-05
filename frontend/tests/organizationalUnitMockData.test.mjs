import assert from "node:assert/strict";
import test from "node:test";

import {
  ORGANIZATIONAL_UNITS,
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
