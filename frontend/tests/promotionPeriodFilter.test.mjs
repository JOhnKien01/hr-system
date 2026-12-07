import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const dashboard = readFileSync(
  fileURLToPath(new URL("../src/pages/Dashboard.jsx", import.meta.url)),
  "utf8",
);
const api = readFileSync(
  fileURLToPath(new URL("../src/api/employeeApi.js", import.meta.url)),
  "utf8",
);
const css = readFileSync(
  fileURLToPath(new URL("../src/styles/pages/Dashboard.css", import.meta.url)),
  "utf8",
);

test("the promotions filter drops This Month and offers a data-driven year picker", () => {
  assert.doesNotMatch(dashboard, /label: "This Month"/);
  assert.doesNotMatch(dashboard, /label: "All Time"/);
  assert.match(dashboard, /This Year/);
  assert.match(dashboard, /import FilterDropdown from "..\/components\/ui\/FilterDropdown"/);
  assert.match(dashboard, /label="Select Year"/);
  assert.doesNotMatch(dashboard, /<select/);
  assert.match(dashboard, /getRecentPromotions\("all"\)/);
  assert.match(dashboard, /setPromotionYears\(data\.years \?\? \[\]\)/);
  assert.match(dashboard, /getRecentPromotions\("year", promotionYear\)/);
});

test("the report label and export key follow the selected year", () => {
  assert.match(dashboard, /promotionPeriodLabel = \(year\) => \(year \? String\(year\) : "This Year"\)/);
  assert.match(dashboard, /periodLabel: promotionPeriodLabel\(promotionYear\)/);
  assert.match(dashboard, /promotionYear \?\? "current",/);
});

test("the API sends the chosen year to the yearly endpoint", () => {
  assert.match(api, /getRecentPromotions\(period = "year", year = null\)/);
  assert.match(api, /year && period === "year" \? `&year=\$\{encodeURIComponent\(year\)\}` : ""/);
});

test("the year trigger matches the This Year pill and keeps white selected text", () => {
  assert.match(css, /\.promotion-period-filter \.filter-dropdown-trigger \{[^}]*border-radius: 999px[^}]*background: transparent/s);
  assert.match(css, /\.promotion-period-filter \.filter-dropdown-trigger\.has-value,\r?\n\.promotion-period-filter \.filter-dropdown-trigger\.has-value:hover,\r?\n\.promotion-period-filter \.filter-dropdown-trigger\.has-value:focus,\r?\n\.promotion-period-filter \.filter-dropdown-trigger\.has-value:active \{[^}]*color: #ffffff/s);
  assert.match(css, /\.promotion-period-filter__option--active,\r?\n\.promotion-period-filter__option--active:hover,\r?\n\.promotion-period-filter__option--active:focus,\r?\n\.promotion-period-filter__option--active:active \{[^}]*color: #ffffff/s);
  assert.match(css, /\.promotion-period-filter \.filter-dropdown-trigger\.has-value span \{[^}]*color: #ffffff/s);
});
