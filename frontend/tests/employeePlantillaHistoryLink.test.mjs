import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const page = read("../src/pages/Employees.jsx");
const styles = read("../src/styles/pages/Employees.css");

test("Plantilla Item Number cell renders a click handler that routes to the position history", () => {
  assert.match(page, /key: "plantilla_item_no"/);
  assert.match(page, /render: \(employee\)/);
  assert.match(page, /employee-plantilla-link/);
  assert.match(page, /\/position-history\/\$\{plantillaId\}/);
});

test("the plantilla item number link is hoverable, focusable and keyboard accessible", () => {
  assert.match(styles, /\.employee-plantilla-link\s*\{[^}]*cursor:\s*pointer/);
  assert.match(styles, /\.employee-plantilla-link:hover,\s*\.employee-plantilla-link:focus-visible\s*\{[^}]*text-decoration:\s*underline/);
  assert.match(styles, /\.employee-plantilla-link:focus-visible\s*\{[^}]*outline/);
});
