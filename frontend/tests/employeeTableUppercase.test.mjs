import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (relPath) =>
  readFileSync(fileURLToPath(new URL(relPath, import.meta.url)), "utf8");

test("Plantilla table uppercases data cells but not controls or placeholders", () => {
  const styles = read("../src/styles/pages/Employees.css");
  assert.match(
    styles,
    /\.employees-table td:not\(\.employee-select-cell\):not\(\.employee-action-cell\):not\(\.no-data\):not\(\.empty-state-cell\)\s*\{[^}]*text-transform:\s*uppercase/,
  );
  assert.match(styles, /\.employees-table td \.not-specified\s*\{[^}]*text-transform:\s*none/);
});

test("COS/JO table uppercases data cells but not controls or placeholders", () => {
  const styles = read("../src/styles/components/ContractServiceTable.css");
  assert.match(
    styles,
    /\.contract-service-table td:not\(\.employee-select-cell\):not\(\.contract-service-action-col\):not\(\.no-data\)\s*\{[^}]*text-transform:\s*uppercase/,
  );
  assert.match(styles, /\.contract-service-table td \.not-specified\s*\{[^}]*text-transform:\s*none/);
});

test("badges and name buttons inherit the display uppercase rule", () => {
  // Badge elements live inside data cells, so no JS changes or per-badge rules
  // are needed; the existing name rules stay intact.
  const employees = read("../src/styles/pages/Employees.css");
  assert.match(employees, /\.employee-name-link\s*\{[^}]*text-transform:\s*uppercase/);
  assert.match(employees, /\.employee-badge\s*\{/);
  const contract = read("../src/styles/components/ContractServiceTable.css");
  assert.match(contract, /\.contract-service-name-button\s*\{[^}]*text-transform:\s*uppercase/);
  assert.match(contract, /\.contract-service-status\s*\{/);
});
