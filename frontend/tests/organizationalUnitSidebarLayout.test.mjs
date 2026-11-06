import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const component = read(
  "../src/components/organizational-unit/OrganizationalUnitSidebar.jsx",
);
const styles = read(
  "../src/styles/components/OrganizationalUnitDashboard.css",
);

const styleRule = (selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return styles.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
};

test("organizational unit names wrap inside the flexible sidebar text column", () => {
  const copy = styleRule(".ou-unit-copy");
  const name = styleRule(".ou-unit-name");

  assert.match(name, /white-space:\s*normal/);
  assert.match(name, /overflow-wrap:\s*anywhere/);
  assert.match(name, /word-break:\s*normal/);
  assert.match(name, /line-height:\s*1\.35/);
  assert.doesNotMatch(name, /white-space:\s*nowrap/);
  assert.match(copy, /flex:\s*1\s*;/);
  assert.match(copy, /min-width:\s*0/);
});

test("sidebar unit rows retain icon, code, name, and centered count badge", () => {
  assert.match(component, /className="ou-unit-icon"/);
  assert.match(component, /className="ou-unit-copy"[\s\S]*?className="ou-unit-code"[\s\S]*?className="ou-unit-name"/);
  assert.match(component, /className="ou-unit-badge"/);
  assert.match(styleRule(".ou-unit-item"), /align-items:\s*center/);
});
