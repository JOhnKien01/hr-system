import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const read = (relative) => readFileSync(new URL(relative, root), "utf8");

const page = read("pages/PlantillaPositionDetail.jsx");
const list = read("pages/PlantillaPositions.jsx");
const routes = read("routes/index.jsx");
const css = read("styles/pages/PlantillaPositionDetail.css");

test("the detail page groups the real plantilla fields into three sections", () => {
  for (const heading of [
    "Basic Information",
    "Organizational Assignment",
    "Position Classification",
  ]) {
    assert.match(page, new RegExp(`title: "${heading}"`));
  }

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
  assert.match(page, /<dl className="ppd-grid">/);
  assert.match(page, /<DetailField/);
  assert.match(page, /getPositionForEdit\(plantillaId\)/);
  assert.match(page, /updatePosition\(\s*plantillaId,\s*buildPositionEditPayload\(values\),?\s*\)/);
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

test("list actions open the dedicated page, history drawers stay untouched", () => {
  assert.match(list, /useNavigate/);
  assert.match(list, /\/positions\/detail\/\$\{plantillaId\}/);
  assert.match(list, /\?edit=1/);
  assert.doesNotMatch(list, /PositionEditDrawer/);
  assert.match(routes, /path: "\/positions\/detail\/:plantillaId"/);
  assert.match(
    read("pages/PositionHistory.jsx"),
    /PositionEditDrawer/,
  );
});

test("styling is a clean responsive blue-and-white card layout", () => {
  assert.match(css, /grid-template-columns: repeat\(auto-fit, minmax\(230px, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 600px\)/);
  assert.match(css, /var\(--primary-color\)/);
  assert.match(css, /var\(--bg-secondary\)/);
  assert.match(css, /\.ppd-field \.field-label,[\s\S]*display: none/);
});
