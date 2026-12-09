import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

const component = read("components/ui/SearchBar.jsx");
const styles = read("styles/components/SearchBar.css");

const callSites = [
  ["components/employees/EmployeeToolbar.jsx", 2],
  ["components/contracts/ContractofServiceToolbar.jsx", 1],
  ["components/certificates/CertificateHistory.jsx", 1],
  ["components/ui/ExportPreviewModal.jsx", 1],
  ["components/dashboard/RetirementMonitoringCard.jsx", 1],
  ["components/organizational-unit/OrganizationalUnitSidebar.jsx", 1],
  ["components/organizational-unit/PlantillaItemsTable.jsx", 1],
  ["pages/Archive.jsx", 1],
  ["pages/TrashBin.jsx", 1],
  ["pages/Dashboard.jsx", 2],
  ["pages/History.jsx", 1],
  ["pages/PositionHistory.jsx", 1],
  ["pages/PlantillaPositions.jsx", 1],
].map(([path, count]) => [read(path), count]);

const toolbarFiles = [
  "components/employees/EmployeeToolbar.jsx",
  "components/contracts/ContractofServiceToolbar.jsx",
  "components/certificates/CertificateHistory.jsx",
  "components/dashboard/RetirementMonitoringCard.jsx",
  "components/organizational-unit/PlantillaItemsTable.jsx",
  "pages/Archive.jsx",
  "pages/TrashBin.jsx",
  "pages/History.jsx",
  "pages/PositionHistory.jsx",
  "pages/PlantillaPositions.jsx",
].map((path) => read(path));

test("list and toolbar searches share one SearchBar component", () => {
  for (const [source, count] of callSites) {
    assert.match(source, /import SearchBar from ["'][^"']*SearchBar["']/);
    assert.equal(
      (source.match(/<SearchBar\b/g) || []).length,
      count,
      "every typed search/filter field must use the shared component",
    );
  }
});

test("migrated searches keep no bespoke wrapper or input markup", () => {
  const legacyMarkup = [
    /employees-search-wrap/,
    /employees-search-clear/,
    /employees-advanced-search-input/,
    /contract-service-search-input/,
    /archive-search-wrap/,
    /archive-search-clear/,
    /dashboard-vacancy-search-field/,
    /dashboard-vacancy-search-clear/,
    /history-search-clear/,
    /record-audit-search/,
    /export-employee-search/,
    /ou-sidebar-search/,
    /className="ou-search"/,
    /retirement-search/,
  ];

  for (const [source] of callSites) {
    for (const markup of legacyMarkup) {
      assert.doesNotMatch(source, markup);
    }
  }
});

test("SearchBar owns the icon, clear button and one consistent surface", () => {
  assert.match(component, /import \{ Search, X \} from "lucide-react"/);
  assert.match(component, /<Search size=\{16\} className="search-bar-icon"/);
  assert.match(component, /className="search-bar-input"/);
  assert.match(component, /aria-label=\{clearLabel\}/);
  assert.match(component, /<X size=\{14\}/);
  assert.match(component, /ariaLabel = placeholder/);
  assert.match(component, /onChange\?\.\(\{ target: \{ value: "" \} \}\)/);
  assert.match(styles, /\.search-bar \{[^}]*max-width:\s*420px/);
  assert.match(styles, /\.search-bar \{[^}]*height:\s*40px/);
  assert.match(styles, /\.search-bar:focus-within/);
});

test("filtered toolbars use the shared two-column layout", () => {
  for (const source of toolbarFiles) {
    assert.match(source, /className="[^"]*search-filter-row[^"]*"/);
  }

  assert.match(styles, /\.search-filter-row > :nth-child\(2\) \{[^}]*margin-left:\s*auto/);
  assert.match(
    styles,
    /@media \(max-width: 1100px\) \{\s*\.search-filter-row > :nth-child\(2\) \{[^}]*margin-left:\s*0/,
  );
});
