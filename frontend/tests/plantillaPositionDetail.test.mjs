import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

const page = read("pages/PlantillaPositionDetail.jsx");
const list = read("pages/PlantillaPositions.jsx");
const routes = read("routes/index.jsx");
const css = read("styles/pages/PlantillaPositionDetail.css");
const floating = read("components/FloatingActionBar.jsx");
const bulkCss = read("styles/components/BulkActionBar.css");

test("the detail page groups the real plantilla fields into three sections", () => {
  for (const heading of [
    "Basic Information",
    "Organizational Assignment",
    "Position Classification",
  ]) {
    assert.match(page, new RegExp(`title: "${heading}"`));
  }
  assert.doesNotMatch(page, /description:/);
  assert.match(page, /grid: "four"/);
  assert.match(page, /grid: "three"/);

  const keys = [...page.matchAll(/\{ key: "(\w+)", label: "[^"]+" \}/g)].map(
    ([, key]) => key,
  );
  assert.deepEqual(keys, [
    "itemNumber",
    "plantillaYear",
    "positionId",
    "salaryGrade",
    "operatingUnitId",
    "organizationalUnitId",
    "placeAssignmentId",
    "ppaAttributionId",
    "areaId",
    "areaTypeId",
    "positionLevelId",
  ]);
});

test("view mode renders text, edit mode uses the existing write path", () => {
  assert.match(page, /<dl className=\{`ppd-grid ppd-grid--\$\{section\.grid\}`\}>/);
  assert.match(page, /<div className=\{`ppd-grid ppd-grid--\$\{section\.grid\}`\}>/);
  assert.match(page, /<DetailField/);
  assert.match(page, /getPositionForEdit\(plantillaId\)/);
  assert.match(page, /updatePosition\(\s*plantillaId,\s*\{\s*\.\.\.buildPositionEditPayload\(values\),\s*passcode\s*\},?\s*\)/);
  assert.match(page, /validatePositionEdit\(values\)/);
  assert.match(page, /<ComboField/);
  assert.match(page, /readOnly=\{false\}/);
  assert.match(page, /err\.fields\) setErrors\(err\.fields\)/);
  assert.doesNotMatch(page, /<input[^>]*disabled/);
});

test("unsaved edits block navigation and a browser unload", () => {
  assert.match(page, /useBlocker\(/);
  assert.match(page, /beforeunload/);
  assert.match(page, /JSON\.stringify\(values\) !== baseline/);
  assert.match(page, /Discard unsaved changes\?/);
  assert.match(page, /blocker\.proceed\?\.\(\)/);
  assert.match(page, /blocker\.reset\?\.\(\)/);
});

test("list rows open the dedicated page in view mode; edit stays on that page", () => {
  assert.match(list, /useNavigate/);
  assert.match(list, /\/positions\/detail\/\$\{plantillaId\}/);
  assert.doesNotMatch(list, /\?edit=1/);
  assert.doesNotMatch(list, /PositionEditDrawer/);
  assert.match(page, /searchParams\.get\("edit"\) === "1"/);
  assert.match(page, /startEditing/);
  assert.match(routes, /path: "\/positions\/detail\/:plantillaId"/);
  assert.match(
    read("pages/PositionHistory.jsx"),
    /openFullHistory/,
  );
});

test("styling is responsive, contained, and uses explicit grid columns", () => {
  assert.match(css, /\.ppd-grid--four \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.ppd-grid--three \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 1200px\) \{[\s\S]*\.ppd-grid--four \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 900px\) \{[\s\S]*\.ppd-grid--three \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*grid-template-columns: 1fr/);
  assert.match(css, /\.ppd-page \*,[\s\S]*box-sizing: border-box;[\s\S]*min-width: 0;[\s\S]*max-width: 100%/);
  assert.match(css, /\.ppd-detail-field dd \{[^}]*overflow-wrap: anywhere;[^}]*word-break: break-word/);
  assert.match(css, /var\(--primary-color\)/);
  assert.match(css, /var\(--bg-secondary\)/);
  assert.match(css, /\.ppd-field \.field-label,[\s\S]*display: none/);
});
