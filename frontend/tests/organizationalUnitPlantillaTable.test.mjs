import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const source = (relative) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const component = source(
  "../src/components/organizational-unit/PlantillaItemsTable.jsx",
);
const styles = source(
  "../src/styles/components/OrganizationalUnitDashboard.css",
);

test("plantilla table puts Plantilla Employee Name between Plantilla Item Number and Plantilla Position Title", () => {
  const headers = [
    ...component.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g),
  ].map((match) => match[1].replace(/\s+/g, " ").trim());

  assert.deepEqual(headers, [
    "#",
    "Plantilla Employee Name",
    "Plantilla Item Number",
    "Plantilla Position Title",
    "Position Level",
    "Status",
  ]);
  assert.match(component, /colSpan=\{6\}/);
});

test("occupied rows show the stored name and vacant rows the word Vacant", () => {
  assert.match(component, /item\.personnelName/);
  assert.match(component, /item\.status === "Vacant"/);
  assert.match(component, /ou-status--vacant/);
});

test("search still covers item number and title, and also personnel name", () => {
  assert.match(component, /item\.itemNumber\.toLowerCase\(\)\.includes\(query\)/);
  assert.match(component, /item\.positionTitle\.toLowerCase\(\)\.includes\(query\)/);
  assert.match(component, /item\.personnelName\?\.toLowerCase\(\)\.includes\(query\)/);
  assert.match(component, /Search plantilla item or position title\.\.\./);
  assert.match(component, /resetFilters/);
});

test("the table fits the card and scrolls vertically only", () => {
  assert.match(styles, /\.ou-table \{[^}]*table-layout:\s*fixed/);
  assert.match(styles, /\.ou-table \.ou-col-personnel \{\s*width:\s*22%;/);
  assert.match(styles, /\.ou-table td\.ou-employee-name \{[^}]*min-width:\s*0/);
  assert.match(styles, /\.ou-table td\.ou-employee-name \{[^}]*overflow-wrap:\s*break-word/);
  assert.match(styles, /\.ou-table-scroll \{[^}]*overflow-x:\s*hidden/);
  assert.match(styles, /\.ou-table-scroll \{[^}]*overflow-y:\s*auto/);
});
