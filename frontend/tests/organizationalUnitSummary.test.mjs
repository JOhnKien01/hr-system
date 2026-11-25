import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  POSITION_LEVELS,
  formatDistributionPercent,
  formatPercent,
  formatRate,
  positionLevelDistribution,
  summarizePlantillaItems,
  VACANT_COLOR,
} from "../src/utils/organizationalUnits.js";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const dashboard = read(
  "../src/components/organizational-unit/OrganizationalUnitDashboard.jsx",
);
const table = read("../src/components/organizational-unit/PlantillaItemsTable.jsx");
const distribution = read(
  "../src/components/organizational-unit/PositionLevelDistribution.jsx",
);
const ouCss = read(
  "../src/styles/components/OrganizationalUnitDashboard.css",
);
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

test("percentages drop only a trailing .0", () => {
  assert.equal(formatPercent(50), "50%");
  assert.equal(formatPercent(30), "30%");
  assert.equal(formatPercent(10), "10%");
  assert.equal(formatPercent(5.3), "5.3%");
  assert.equal(formatPercent(4.7), "4.7%");
  assert.equal(formatPercent(NaN), "0%");
  assert.equal(formatRate(100), "100%");
  assert.equal(formatRate(77.25), "77.3%");
  assert.equal(formatDistributionPercent(1, 4), "25%");
  assert.equal(formatDistributionPercent(1, 0), "0%");
  assert.equal(formatDistributionPercent(8, 150), "5.3%");
  assert.equal(POSITION_LEVELS.length, 4);
});

test("the unit loader re-arms its mount guard on StrictMode effect replay", () => {
  // StrictMode runs mount effect → cleanup → mount effect on the same
  // instance. Without re-arming, the second load sees a stale false guard
  // and returns without ever setting units, so the page sticks on Loading.
  assert.match(dashboard, /mountedRef\.current = true/);
  assert.match(dashboard, /loadUnits\(\);/);
});

test("the vacant stat uses the global danger palette", () => {
  assert.match(
    ouCss,
    /\.ou-stat--vacant\s*\{[^}]*background:\s*var\(--danger-bg/,
  );
  assert.match(
    ouCss,
    /\.ou-stat--vacant\s*\{[^}]*var\(--danger-color/,
  );
  assert.match(
    ouCss,
    /\.ou-stat--vacant \.ou-stat-icon\s*\{[^}]*color:\s*var\(--danger-color/,
  );
});

test("the distribution chart uses occupied counts plus one combined Vacant segment", () => {
  const summary = {
    recordCount: 150,
    occupied: 135,
    vacant: 15,
    levels: [
      { code: "K", name: "Key", color: "#2563eb", total: 8, occupied: 8, vacant: 0 },
      { code: "T", name: "Technical", color: "#16a34a", total: 45, occupied: 45, vacant: 0 },
      {
        code: "S",
        name: "Support to Technical",
        color: "#f59e0b",
        total: 7,
        occupied: 7,
        vacant: 0,
      },
      {
        code: "A",
        name: "Administrative",
        color: "#7c3aed",
        total: 75,
        occupied: 75,
        vacant: 0,
      },
    ],
  };

  const categories = positionLevelDistribution(summary);
  assert.deepEqual(
    categories.map((category) => [category.name, category.value]),
    [
      ["Key", 8],
      ["Technical", 45],
      ["Support to Technical", 7],
      ["Administrative", 75],
      ["Vacant", 15],
    ],
  );
  assert.deepEqual(
    categories.map((category) => +category.percent.toFixed(2)),
    [5.33, 30, 4.67, 50, 10],
  );
  assert.equal(categories.at(-1).color, VACANT_COLOR);
  assert.equal(categories.reduce((sum, item) => sum + item.value, 0), 150);

  // The donut reads the shared transformation, never `level.total`.
  assert.match(distribution, /positionLevelDistribution\(summary\)/);
  assert.doesNotMatch(distribution, /level\.total/);
  assert.match(distribution, /percentageLabels: \{ total: summary\.recordCount \}/);
  assert.match(distribution, /formatPercent\(percentage\)/);
  assert.match(distribution, /\{tooltip\.percentage\}/);
});
