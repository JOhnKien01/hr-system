import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const cards = readFileSync(new URL("components/leave/LeaveSummaryCards.jsx", root), "utf8");
const tab = readFileSync(new URL("components/leave/LeaveRecordsTab.jsx", root), "utf8");
const css = readFileSync(
  new URL("styles/components/LeaveRecords.css", root),
  "utf8"
);
const settings = readFileSync(
  new URL("pages/SettingsLeaveEntitlements.jsx", root),
  "utf8"
);
const settingsPage = readFileSync(new URL("pages/SettingsPage.jsx", root), "utf8");

test("the annual overview sits beside the VL and SL balance cards", () => {
  assert.match(cards, /Annual Leave Overview/);
  assert.match(cards, /className="leave-summary-cards"[\s\S]*className="leave-annual-card"/);
  assert.match(cards, /Total remaining annual credits/);
  assert.match(tab, /annualOverview=\{visibleData\?\.annualOverview\}/);
});

test("each configured category shows Total, Used and Remaining", () => {
  assert.match(cards, /annualOverview\?\.categories \|\| \[\]/);
  assert.match(cards, /leave-annual-total/);
  assert.match(cards, /leave-annual-used/);
  assert.match(cards, /leave-annual-remaining/);
  assert.match(cards, /Leave Category/);
  assert.match(css, /\.leave-annual-table thead th \{[\s\S]*?background: #e7f0fb;/);
  assert.match(css, /\.leave-annual-remaining \{ color: #15803d; \}/);
  assert.match(css, /\.leave-annual-used \{ color: #b91c1c; \}/);
});

test("the annual table lists only FL/ML, SPL and Wellness", () => {
  assert.match(cards, /\["FL_ML", "SPL", "WL"\]\.includes\(category\.code\)/);
  const annualSection = cards.slice(cards.indexOf('className="leave-annual-card"'));
  assert.doesNotMatch(annualSection, /Vacation Leave|Sick Leave/);
  assert.match(annualSection, /\{Number\(visibleTotal \|\| 0\)\.toFixed\(0\)\}/);
});

test("entitlements are configurable in Settings, not hardcoded", () => {
  assert.match(settings, /getLeaveEntitlements/);
  assert.match(settings, /updateLeaveEntitlement/);
  assert.match(settings, /Annual entitlement/);
  assert.match(settingsPage, /leave-entitlements/);
  // The card only renders what the API returned; no entitlement literals.
  assert.doesNotMatch(cards, /annualDays\s*[:=]\s*\d/);
});
