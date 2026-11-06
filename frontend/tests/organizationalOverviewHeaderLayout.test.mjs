import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const styles = readFileSync(
  fileURLToPath(
    new URL(
      "../src/styles/components/OrganizationalUnitDashboard.css",
      import.meta.url,
    ),
  ),
  "utf8",
);

const styleRule = (selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
};

test("long organizational unit names wrap without moving desktop stats", () => {
  const header = styleRule(".organizational-overview-header");
  const title = styleRule(".organizational-overview-header .ou-header");
  const titleCopy = styleRule(".ou-header-copy");
  const name = styleRule(".ou-header-name");
  const stats = styleRule(".organizational-overview-header .ou-stats");

  assert.match(header, /flex-wrap:\s*nowrap/);
  assert.match(title, /flex:\s*1\s+1\s+0/);
  assert.match(title, /min-width:\s*0/);
  assert.match(titleCopy, /flex:\s*1/);
  assert.match(name, /min-width:\s*0/);
  assert.match(name, /overflow-wrap:\s*anywhere/);
  assert.match(stats, /flex:\s*0\s+0\s+auto/);
});

test("organizational overview still stacks its header on narrow screens", () => {
  assert.match(
    styles,
    /@media \(max-width: 768px\)\s*\{[\s\S]*?\.organizational-overview-header\s*\{[^}]*flex-direction:\s*column/,
  );
});
