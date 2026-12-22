import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildPositionEditPayload,
  validateNewPositionTitle,
  validatePositionEdit,
} from "../src/utils/positionEdit.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (relative) => readFileSync(path.join(here, "..", "src", relative), "utf8");

const api = read("api/positionHistoryApi.js");
const page = read("pages/PlantillaPositions.jsx");
const modal = read("components/position-history/PositionCreateModal.jsx");
const css = read("styles/pages/PlantillaPositions.css");

test("the create form reuses the shared plantilla validation", () => {
  assert.match(modal, /validatePositionEdit\(values\)/);
  assert.match(modal, /buildPositionEditPayload\(values\)/);
  assert.match(modal, /import SecurityPasscodeConfirmDialog/);
  assert.match(modal, /setConfirmOpen\(true\)/);
  assert.match(modal, /createPosition\(buildPositionEditPayload\(values\), passcode\)/);

  // An empty create form must fail on the four core fields, not silently post.
  const errors = validatePositionEdit({});
  assert.match(errors.itemNumber, /required/i);
  assert.match(errors.plantillaYear, /1901 and 2155/);
  assert.match(errors.positionId, /position title/i);
  assert.match(errors.salaryGrade, /1 and 127/);
});

test("the API layer posts to /positions and reads the create options", () => {
  assert.match(api, /export async function createPosition\(payload, passcode\)/);
  assert.match(api, /`\$\{API_URL\}\/positions`,\s*writeOptions\("POST", \{ \.\.\.payload, passcode \}\)/);
  assert.match(api, /export async function getPositionCreateOptions\(\)/);
  assert.match(api, /`\$\{API_URL\}\/positions\/options`/);
});

test("every position write carries the application lock passcode", () => {
  assert.match(api, /export async function updatePosition\(plantillaId, payload, passcode\)/);
  assert.match(api, /writeOptions\("PUT", \{ \.\.\.payload, passcode \}\)/);
  assert.match(api, /export async function deletePosition\(plantillaId, passcode\)/);
  assert.match(api, /writeOptions\("DELETE", \{ passcode \}\)/);

  const drawer = read("components/position-history/PositionEditDrawer.jsx");
  assert.match(drawer, /setConfirmOpen\(true\)/);
  assert.match(
    drawer,
    /updatePosition\(plantillaId, buildPositionEditPayload\(values\), passcode\)/,
  );
});

test("only an admin can delete, and only through the passcode dialog", () => {
  assert.match(page, /deletePosition\(deleteTarget\.plantillaId, passcode\)/);
  assert.match(page, /className="ph-row-action"/);
  assert.match(page, /\{isAdmin && \(\s*<td className="ph-col-actions">/);
  assert.match(page, /<SecurityPasscodeConfirmDialog/);
  assert.match(page, /open=\{Boolean\(deleteTarget\)\}/);
  assert.match(page, /onCancel=\{\(\) => \{\s*if \(!deleting\) setDeleteTarget\(null\);/);
});

test("only an admin sees the Add Position action", () => {
  assert.match(page, /const \{ account \} = useAccount\(\)/);
  assert.match(page, /account\?\.role === "admin"/);
  assert.match(page, /className="add-employee-btn"/);
  assert.match(page, /Add Position/);
  // The button and the modal are both behind the admin check.
  assert.match(page, /\{isAdmin && \([\s\S]*?Add Position[\s\S]*?\)\}/);
  assert.match(page, /\{createOpen && isAdmin && \(/);
});

test("a successful create refreshes the list", () => {
  assert.match(page, /const \[refreshKey, setRefreshKey\] = useState\(0\)/);
  assert.match(page, /\}, \[refreshKey\]\);/);
  assert.match(page, /onCreated=\{\(\) => setRefreshKey\(\(key\) => key \+ 1\)\}/);
});

test("the modal is an accessible dialog with no employee or history writes", () => {
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-labelledby="position-create-title"/);
  assert.match(modal, /createPosition\(buildPositionEditPayload\(values\), passcode\)/);
  assert.match(modal, /showSuccess\("Position added successfully\."/);
  assert.match(modal, /err\.fields/);
  // The field itself is the dropdown trigger; a second chevron renders as a
  // stray bar under the input in this modal, so it must not be passed.
  assert.doesNotMatch(modal, /showChevron/);
  assert.doesNotMatch(modal, /personnelId/);
  assert.doesNotMatch(modal, /serviceRecord/);
  assert.doesNotMatch(modal, /officialEmployment/);
});

test("the salary grade field rejects negative and non-integer input", () => {
  const drawer = read("components/position-history/PositionEditDrawer.jsx");
  for (const source of [modal, drawer]) {
    assert.match(source, /min="1"/);
    assert.match(source, /max="127"/);
    assert.match(
      source,
      /\["-", "\+", "e", "E", "\.", ","\]\.includes\(event\.key\)/,
    );
  }
});

test("Add Position can create a new position title with its code", () => {
  assert.match(modal, /validateNewPositionTitle/);
  assert.match(modal, /newPositionTitle/);
  assert.match(modal, /newPositionCode/);
  const errors = validateNewPositionTitle({});
  assert.match(errors.newPositionTitle, /required/i);
  assert.match(errors.newPositionCode, /required/i);
  const payload = buildPositionEditPayload({
    itemNumber: "66",
    plantillaYear: "2026",
    salaryGrade: "10",
    newPositionTitle: "New Role",
    newPositionCode: "nr1",
  });
  assert.equal(payload.newPositionTitle, "New Role");
  assert.equal(payload.newPositionCode, "NR1");
  assert.equal(payload.positionId, undefined);
});

test("the page header fits the new action without moving the shared header", () => {
  assert.match(css, /\.plantilla-positions \.ph-header \{/);
  assert.match(css, /justify-content: space-between;/);
});
