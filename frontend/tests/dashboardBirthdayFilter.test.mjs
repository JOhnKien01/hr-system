import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dashboardPath = fileURLToPath(
  new URL("../src/pages/Dashboard.jsx", import.meta.url),
);
const dashboardSource = readFileSync(dashboardPath, "utf8");
// The birthday card is now the only card in its own tab, so the block ends at
// the tab's closing </section> rather than at the next dashboard card.
const birthdayCard = dashboardSource.match(
  /<div className="dashboard-card birthday-card">([\s\S]*?)(?=\n\s*<\/section>)/,
);

test("Upcoming Birthdays card has no period filter", () => {
  assert.ok(birthdayCard, "Upcoming Birthdays card should exist");
  assert.doesNotMatch(birthdayCard[1], /Birthdays period|birthday-filter-row/);
});

test("Upcoming Birthdays card uses the upcoming window, not the current-year window", () => {
  // The card used to render straight from the dashboard stats snapshot, which
  // keeps each person's NEXT birthday (wrapping into next year when this
  // year's already passed). After moving the filter client-side it defaulted
  // to the "year" window (today → Dec 31 this year), which drops people whose
  // next birthday is next year — the card rendered empty even with upcoming
  // birthdays on record.
  assert.match(
    dashboardSource,
    /setUpcomingBirthdays\(filterBirthdays\(combined, "all"\)\)/,
  );
});

test("Recent Promotions period filter remains available", () => {
  assert.match(dashboardSource, /aria-label="Promotions period"/);
});
