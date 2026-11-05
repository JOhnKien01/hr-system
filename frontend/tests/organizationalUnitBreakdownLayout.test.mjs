import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const source = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const component = source(
  "../src/components/organizational-unit/PositionLevelBreakdown.jsx",
);
const styles = source(
  "../src/styles/components/OrganizationalUnitDashboard.css",
);

const styleRule = (selector, stylesheet = styles) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return stylesheet.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
};

test("breakdown table keeps six columns and fits the card at full width", () => {
  const headers = [
    ...component.matchAll(/<th scope="col">([\s\S]*?)<\/th>/g),
  ].map((match) => match[1].trim());

  assert.deepEqual(headers, [
    "Code",
    "Position Level",
    "Loaded",
    "Occupied Loaded",
    "Vacant Loaded",
    "Loaded Occupancy Rate",
  ]);
  assert.match(styleRule(".ou-breakdown"), /width:\s*100%/);
  assert.match(styleRule(".ou-breakdown"), /table-layout:\s*fixed/);
  assert.doesNotMatch(styleRule(".ou-breakdown"), /min-width:/);
  const widths = [
    ...styles.matchAll(
      /\.ou-breakdown th:nth-child\(\d+\)\s*\{[^}]*width:\s*(\d+)%/g,
    ),
  ].map((match) => Number(match[1]));
  assert.equal(widths.length, 6);
  assert.equal(widths.reduce((total, width) => total + width, 0), 100);
});

test("breakdown headings wrap and numeric headings are centered", () => {
  assert.match(styleRule(".ou-breakdown th"), /white-space:\s*normal/);
  assert.match(styleRule(".ou-breakdown th"), /text-align:\s*center/);
  assert.match(
    styles.match(
      /\.ou-breakdown th:nth-child\(1\),\s*\.ou-breakdown th:nth-child\(2\)\s*\{([^}]+)\}/,
    )?.[1] ?? "",
    /text-align:\s*left/,
  );
});

test("narrow screens reduce breakdown spacing and only then allow scrolling", () => {
  assert.match(styleRule(".ou-breakdown-scroll"), /overflow-x:\s*auto/);
  assert.match(
    styles,
    /@media \(max-width: 480px\)[\s\S]*?\.ou-breakdown\s*\{[^}]*min-width:\s*360px/,
  );
  assert.match(
    styles,
    /@media \(max-width: 480px\)[\s\S]*?\.ou-breakdown\s+th,\s*\.ou-breakdown\s+td\s*\{[^}]*padding:/,
  );
});
