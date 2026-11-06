import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  POSITION_LEVELS,
  formatDistributionPercent,
  formatRate,
  summarizePlantillaItems,
} from "../src/utils/organizationalUnits.js";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const dashboard = read(
  "../src/components/organizational-unit/OrganizationalUnitDashboard.jsx",
);
const table = read("../src/components/organizational-unit/PlantillaItemsTable.jsx");
const api = read("../src/api/employeeApi.js");

const unit = {
  code: "44.0000",
  name: "Cordillera Administrative Region (DOTr - CAR)",
  totalPlantillaItems: 5,
  plantillaItems: [
    { id: 1, levelCode: "T", levelName: "Technical", status: "Occupied" },
    { id: 2, levelCode: "T", levelName: "Technical", status: "Vacant" },
    { id: 3, levelCode: "A", levelName: "Administrative", status: "Occupied" },
    { id: 4, levelCode: "K", levelName: "Key", status: "Occupied" },
    { id: 5, levelCode: "S", levelName: "Support to Technical", status: "Occupied" },
  ],
};

test("the dashboard loads units from the API, never the mock module", () => {
  assert.match(dashboard, /getOrganizationalUnitsOverview\(/);
  assert.doesNotMatch(dashboard, /organizationalUnitMockData/);
  assert.match(api, /export async function getOrganizationalUnitsOverview/);
  assert.match(api, /\/employees\/organizational-units/);
  assert.doesNotMatch(table, /organizationalUnitMockData/);
});

test("summaries count every returned plantilla item once", () => {
  const summary = summarizePlantillaItems(unit);

  assert.equal(summary.recordCount, 5);
  assert.equal(summary.totalPlantillaItems, 5);
  assert.equal(summary.occupied, 4);
  assert.equal(summary.vacant, 1);
  assert.equal(summary.occupancyRate, 80);
});

test("levels keep the reference-table order and their per-level counts", () => {
  const summary = summarizePlantillaItems(unit);

  assert.deepEqual(
    summary.levels.map(({ code, name, total, occupied, vacant }) => [
      code,
      name,
      total,
      occupied,
      vacant,
    ]),
    [
      ["K", "Key", 1, 1, 0],
      ["T", "Technical", 2, 1, 1],
      ["S", "Support to Technical", 1, 1, 0],
      ["A", "Administrative", 1, 1, 0],
    ],
  );
  assert.equal(summary.levels[1].occupancyRate, 50);
  assert.equal(
    summary.levels.reduce((total, level) => total + level.total, 0),
    summary.recordCount,
  );
});

test("a level outside the reference list still reports its records", () => {
  const summary = summarizePlantillaItems({
    code: "99.0000",
    totalPlantillaItems: 2,
    plantillaItems: [
      { id: 1, levelCode: "X", levelName: "Special", status: "Vacant" },
      { id: 2, levelCode: "K", levelName: "Key", status: "Occupied" },
    ],
  });

  assert.deepEqual(
    summary.levels.map(({ code, name, color }) => [code, name, Boolean(color)]),
    [
      ["K", "Key", true],
      ["X", "Special", true],
    ],
  );
  assert.equal(summary.vacant, 1);
});

test("an empty unit summarizes to zeroes without dividing by zero", () => {
  const summary = summarizePlantillaItems({
    code: "98.0000",
    totalPlantillaItems: 0,
    plantillaItems: [],
  });

  assert.equal(summary.recordCount, 0);
  assert.equal(summary.occupancyRate, 0);
  assert.deepEqual(summary.levels, []);
  assert.equal(formatRate(summary.occupancyRate), "0%");
});

test("rates and distribution percentages format as whole or one-decimal", () => {
  assert.equal(formatRate(100), "100%");
  assert.equal(formatRate(77.25), "77.3%");
  assert.equal(formatDistributionPercent(1, 4), "25.0%");
  assert.equal(formatDistributionPercent(1, 0), "0.0%");
  assert.equal(POSITION_LEVELS.length, 4);
});
