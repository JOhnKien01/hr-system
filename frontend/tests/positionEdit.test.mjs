import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPositionEditPayload,
  validatePositionEdit,
} from "../src/utils/positionEdit.js";

const valid = {
  itemNumber: "12",
  plantillaYear: "2019",
  positionId: 4,
  salaryGrade: 7,
  ppaAttributionId: 1,
  operatingUnitId: 2,
  areaId: "",
  areaTypeId: "",
  placeAssignmentId: 5,
  positionLevelId: 3,
  organizationalUnitId: "",
};

test("valid plantilla edits pass and empty optional links become null", () => {
  assert.deepEqual(validatePositionEdit(valid), {});
  const payload = buildPositionEditPayload(valid);
  assert.equal(payload.itemNumber, "12");
  assert.equal(payload.positionId, 4);
  assert.equal(payload.salaryGrade, 7);
  assert.equal(payload.areaId, null);
  assert.equal(payload.organizationalUnitId, null);
});

test("required fields, year, grade and foreign keys are validated", () => {
  const errors = validatePositionEdit({
    ...valid,
    itemNumber: "   ",
    plantillaYear: "20xx",
    positionId: "",
    salaryGrade: 0,
    operatingUnitId: "abc",
  });

  assert.match(errors.itemNumber, /required/);
  assert.match(errors.plantillaYear, /between 1901 and 2155/);
  assert.match(errors.positionId, /position title/);
  assert.match(errors.salaryGrade, /between 1 and 127/);
  assert.match(errors.operatingUnitId, /operating unit/);
});

test("item number and salary grade stay inside schema bounds", () => {
  const errors = validatePositionEdit({
    ...valid,
    itemNumber: "x".repeat(31),
    salaryGrade: 128,
  });
  assert.match(errors.itemNumber, /30 characters/);
  assert.match(errors.salaryGrade, /127/);
});
