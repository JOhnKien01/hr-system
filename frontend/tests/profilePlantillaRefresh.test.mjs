import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { plantillaFromEmployee } from "../src/utils/employeeRecord.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const profileSource = source("../src/pages/EmployeeProfile.jsx");
const headerSource = source("../src/components/employees/ProfileHeader.jsx");

const promotedRow = {
  plantilla_id: 77,
  plantilla_item_no: "DOTr-2026-077",
  position_title: "Senior Administrative Officer",
  salary_grade: 18,
  step: 3,
  area_name: "Central Office",
  area_type_name: "Main",
  position_level_name: "Second Level",
  p_pa_attribute: "P/A/2026-11",
  operating_unit_name: "Administrative Service",
  place_name: "Central Office, Manila",
};

test("the plantilla draft is rebuilt from the fresh employee row after a promotion", () => {
  assert.deepEqual(plantillaFromEmployee(promotedRow), {
    plantillaId: 77,
    step: 3,
    positionTitle: "Senior Administrative Officer",
    salaryGrade: 18,
    area: "Central Office",
    areaType: "Main",
    positionLevel: "Second Level",
    ppaAttribution: "P/A/2026-11",
    operatingUnit: "Administrative Service",
    placeOfAssignment: "Central Office, Manila",
  });
});

test("missing assignment values fall back to empty strings instead of stale text", () => {
  assert.deepEqual(plantillaFromEmployee({}), {
    plantillaId: "",
    step: "",
    positionTitle: "",
    salaryGrade: "",
    area: "",
    areaType: "",
    positionLevel: "",
    ppaAttribution: "",
    operatingUnit: "",
    placeOfAssignment: "",
  });
});

test("the profile applies the fresh row to the whole plantilla draft, not only Step", () => {
  assert.match(profileSource, /plantillaFromEmployee/);
  // The old refresh copied only `step`, leaving every other assignment field
  // from the previous plantilla.
  assert.doesNotMatch(
    profileSource,
    /setPlantillaData\(\(previous\) => \(\{\s*\.\.\.previous,\s*step: refreshed\.step/,
  );
  assert.match(profileSource, /setPlantillaData\(plantillaFromEmployee\(/);
});

test("a mutation can await one fresh detail fetch and skip the duplicate refresh", () => {
  assert.match(profileSource, /refreshEmployeeDetail/);
  assert.match(profileSource, /detailAlreadyFreshRef/);
  assert.match(profileSource, /detailSeqRef/, "older responses cannot overwrite newer rows");
});

test("the header renders a placeholder when the item number is missing", () => {
  assert.match(headerSource, /employee\?\.plantillaNo\s*\|\|\s*"—"/);
});
