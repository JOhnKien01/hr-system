import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  mapHoldersForDisplay,
  mapPositionForDisplay,
} from "../src/utils/positionHistoryAdapter.js";
import {
  filterPlantillaPositions,
  sortPlantillaPositions,
} from "../src/utils/plantillaPositions.js";

const root = new URL("../src/", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

const shell = read("pages/PositionManagement.jsx");
const listing = read("pages/PositionHistory.jsx");
const plantilla = read("pages/PlantillaPositions.jsx");
const drawer = read("components/position-history/PositionDetailsDrawer.jsx");
const editDrawer = read("components/position-history/PositionEditDrawer.jsx");
const api = read("api/positionHistoryApi.js");
const routes = read("routes/index.jsx");
const sidebar = read("components/Sidebar.jsx");

test("shell is Positions with history first and default", () => {
  assert.match(shell, /<h1 className="pm-title">Positions<\/h1>/);
  assert.match(shell, /label: "Position Management"/);
  assert.match(plantilla, /<h1 className="ph-title">Position Management<\/h1>/);
  assert.match(shell, /id: "history"[\s\S]*id: "positions"/);
  assert.match(shell, /requested === "positions" \? "positions" : "history"/);
  assert.doesNotMatch(shell, /registry|requests/i);
  assert.match(shell, /<PositionHistory\s+embedded/);
  assert.match(shell, /<PlantillaPositions\s*\/>/);
  assert.doesNotMatch(shell, /editable=/);
});

test("position history keeps its existing page and is not edited by the shell", () => {
  assert.match(shell, /title="Position History"/);
  assert.doesNotMatch(shell, /subtitle=/);
  assert.doesNotMatch(listing, /Registry of plantilla positions|subtitle|ph-list-subtitle/);
  assert.doesNotMatch(plantilla, /ph-list-subtitle/);
  assert.match(listing, /getPositionHistory/);
  assert.match(listing, /onClick=\{\(\) => openFullHistory\(position\)\}/);
  assert.match(listing, /navigate\(`\/position-history\/\$\{position\.plantillaId\}/);
  assert.doesNotMatch(listing, /ph-col-actions|ph-row-actions|ph-action-btn|View Details|View Position History/);
});

test("plantilla positions shows only plantilla fields", () => {
  for (const label of [
    "Plantilla Item Number",
    "Position Title",
    "Salary Grade",
    "Operating Unit",
    "Position Level",
  ]) {
    assert.match(plantilla, new RegExp(label));
  }
  for (const label of [
    "Current Employee",
    "Total Incumbents",
    "Position Occupancy",
    "Position Status",
    "currentEmployee",
    "previousHoldersCount",
    "positionStatus",
  ]) {
    assert.doesNotMatch(plantilla, new RegExp(label, "i"));
  }
  assert.match(plantilla, /getPositionHistory\(\)/);
  assert.doesNotMatch(plantilla, /<PositionEditDrawer/);
});

test("plantilla rows open the detail page; edit stays on that page", () => {
  assert.match(plantilla, /const openDetail = \(plantillaId\) =>/);
  assert.match(plantilla, /\/positions\/detail\/\$\{plantillaId\}/);
  assert.match(plantilla, /className="ph-row ph-row--clickable"/);
  assert.match(plantilla, /onClick=\{\(\) => openDetail\(position\.plantillaId\)\}/);
  assert.match(plantilla, /<button type="button" className="ph-position-link">/);
  // The empty row spans the visible columns; admins see the Actions column.
  assert.match(plantilla, /colSpan=\{isAdmin \? 7 : 6\}/);
  assert.doesNotMatch(plantilla, /\?edit=1/);
  // The only in-row action is the admin delete; view and edit stay on the
  // detail page.
  assert.doesNotMatch(plantilla, /ph-row-actions|ph-action-btn|Eye|Pencil/);
  assert.match(plantilla, /title="Delete this plantilla item"/);

  const css = read("styles/pages/PlantillaPositions.css");
  assert.match(css, /\.ph-row--clickable \{\s*cursor: pointer/);
  assert.match(css, /\.ph-position-link \{/);
});

test("direct edits use a dedicated real backend contract", () => {
  assert.match(api, /getPositionForEdit/);
  assert.match(api, /\/positions\/\$\{encodeURIComponent\(plantillaId\)\}\/edit/);
  assert.match(api, /export async function updatePosition/);
  assert.match(editDrawer, /getPositionForEdit/);
  assert.match(editDrawer, /updatePosition/);
  assert.match(editDrawer, /buildPositionEditPayload/);
  assert.match(editDrawer, /showSuccess/);
  assert.match(editDrawer, /showError/);
  assert.doesNotMatch(editDrawer, /Current employee|Occupancy|View full history/i);
});

test("details drawer reads the existing detail endpoint and has three tabs", () => {
  assert.match(drawer, /getPositionHistoryDetail/);
  for (const label of ["Overview", "Assignment", "History"]) {
    assert.match(drawer, new RegExp(`label: "${label}"`));
  }
  assert.doesNotMatch(drawer, /Modifications|modification requests are not available/i);
  assert.match(drawer, /direct edits are available[\s\S]*Position Management section/i);
});

test("the history listing count uses the API total and clearing filters keeps the section", () => {
  assert.match(listing, /contract-service-total-number">{summary\.total}</);
  assert.match(listing, /const next = new URLSearchParams\(searchParams\);/);
  assert.match(listing, /for \(const key of FILTER_KEYS\) next\.delete\(key\);/);
});

test("route and sidebar use Positions while keeping the legacy URL", () => {
  assert.match(routes, /path: "\/positions"/);
  assert.match(routes, /path: "\/position-history"/);
  assert.match(sidebar, /to: "\/positions"/);
  assert.match(sidebar, /label: "Positions"/);
  assert.match(sidebar, /bases: \["\/positions", "\/position-history"\]/);
});

test("plantilla filters ignore employee and history data", () => {
  const rows = [
    {
      plantillaId: 1,
      itemNumber: "OSEC-DOTrB-AAA-1-2019",
      positionTitle: "ADMINISTRATIVE AIDE I",
      salaryGrade: 1,
      operatingUnit: "Unit A",
      levelName: "1",
      currentEmployee: { fullName: "JUAN CRUZ" },
      positionStatus: "Occupied",
    },
    {
      plantillaId: 2,
      itemNumber: "OSEC-DOTrB-BBB-2-2019",
      positionTitle: "CLERK III",
      salaryGrade: 3,
      operatingUnit: "Unit B",
      levelName: "3",
      currentEmployee: null,
      positionStatus: "Vacant",
    },
  ];

  assert.deepEqual(
    filterPlantillaPositions(rows, { search: "clerk" }).map((row) => row.plantillaId),
    [2],
  );
  assert.deepEqual(
    filterPlantillaPositions(rows, { search: "juan" }).map((row) => row.plantillaId),
    [],
  );
  assert.deepEqual(
    filterPlantillaPositions(rows, { operatingUnit: "Unit A" }).map((row) => row.plantillaId),
    [1],
  );
  assert.deepEqual(
    filterPlantillaPositions(rows, { salaryGrade: "3" }).map((row) => row.plantillaId),
    [2],
  );
  assert.deepEqual(
    sortPlantillaPositions(rows, { key: "salaryGrade", direction: "desc" }).map((row) => row.plantillaId),
    [2, 1],
  );
});

test("detail adapter maps backend field names into the existing table shape", () => {
  const position = mapPositionForDisplay({
    plantillaId: 12,
    itemNumber: "ITEM-1",
    positionTitle: "ADMINISTRATIVE AIDE I",
    salaryGrade: 1,
    operatingUnit: "DOTr CAR",
    placeName: "Baguio",
    positionStatus: "Occupied",
    currentEmployee: { employmentStatus: "Permanent" },
  });

  assert.equal(position.occupancy, "Occupied");
  assert.equal(position.employmentStatus, "Permanent");
  assert.equal(
    mapPositionForDisplay({ positionStatus: "Vacant" }).employmentStatus,
    "Not recorded",
  );
  assert.equal(position.officeAssignment, "DOTr CAR · Baguio");

  const [holder] = mapHoldersForDisplay(
    [
      {
        employeeName: "JUAN D. CRUZ",
        inclusiveFrom: "2021-11-02",
        inclusiveTo: null,
        employmentStatus: "Permanent",
        designation: "ADMINISTRATIVE AIDE I",
        source: "system",
        isCurrent: true,
        personnelId: 7,
      },
    ],
    position,
  );

  assert.equal(holder.fullName, "JUAN D. CRUZ");
  assert.equal(holder.startDate, "2021-11-02");
  assert.equal(holder.type, "current");
  assert.equal(holder.source, "Employee Record");
  assert.equal(holder.canEdit, false);
});

test("manual holder adapter preserves the edit key and payload fields", () => {
  const [holder] = mapHoldersForDisplay(
    [
      {
        manualHolderId: 5,
        employeeName: "DARIO CASTRO DULAY",
        inclusiveFrom: "2019-05-01",
        inclusiveTo: "2020-04-30",
        source: "manual",
        canEdit: true,
        positionTitle: "ADMINISTRATIVE AIDE I",
        appointmentPeriod: "Permanent",
        officeAssignment: "DOTr CAR",
        remarks: "Promoted",
      },
    ],
    { itemNumber: "ITEM-1" },
  );

  assert.equal(holder.id, "manual-5");
  assert.equal(holder.manualHolderId, 5);
  assert.equal(holder.canEdit, true);
  assert.equal(holder.plantillaItemNumber, "ITEM-1");
  assert.equal(holder.officeAssignment, "DOTr CAR");
});
