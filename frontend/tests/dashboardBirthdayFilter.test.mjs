import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dashboardPath = fileURLToPath(
  new URL("../src/pages/Dashboard.jsx", import.meta.url),
);
const dashboardSource = readFileSync(dashboardPath, "utf8");
const birthdayCard = dashboardSource.match(
  /<div className="dashboard-card birthday-card">([\s\S]*?)(?=\n\s*<div className="dashboard-card")/,
);

test("Upcoming Birthdays card has no period filter", () => {
  assert.ok(birthdayCard, "Upcoming Birthdays card should exist");
  assert.doesNotMatch(birthdayCard[1], /Birthdays period|birthday-filter-row/);
});

test("Recent Promotions period filter remains available", () => {
  assert.match(dashboardSource, /aria-label="Promotions period"/);
});
