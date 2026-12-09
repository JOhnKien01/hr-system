import assert from "node:assert/strict";
import test from "node:test";

import {
  compareEmployeeNames,
  employeeNameSortValue,
  formatEmployeeName,
  formatEmployeeNameByLastName,
} from "../src/utils/display.js";

// Structured records straight from the employee API: multi-word given name,
// middle initial, multi-word surname, and a suffix stored with the surname.
const DAISY = {
  first_name: "DAISY GAY",
  middle_name: "P.",
  last_name: "PAYADKEO ACIERTO",
};
const JOHN = { first_name: "JOHN PAUL", middle_name: "N", last_name: "ASUNCION" };
const MARIA = {
  first_name: "MARIA",
  middle_name: "",
  last_name: "DELA CRUZ JR.",
};

const sortByName = (people, mode, direction) =>
  [...people].sort((a, b) => compareEmployeeNames(a, b, mode, direction));

test("first name format keeps middle names and multi-word names", () => {
  assert.equal(formatEmployeeName(DAISY), "DAISY GAY P. PAYADKEO ACIERTO");
  assert.equal(formatEmployeeName(JOHN), "JOHN PAUL N ASUNCION");
});

test("last name format puts the surname first, keeping the middle name", () => {
  assert.equal(
    formatEmployeeNameByLastName(DAISY),
    "PAYADKEO ACIERTO, DAISY GAY P.",
  );
  assert.equal(formatEmployeeNameByLastName(JOHN), "ASUNCION, JOHN PAUL N");
});

test("suffix_name is appended once and never doubled with a legacy surname", () => {
  const juan = { first_name: "JUAN", last_name: "DELA CRUZ", suffix_name: "JR." };

  assert.equal(formatEmployeeName(juan), "JUAN DELA CRUZ JR.");
  assert.equal(formatEmployeeNameByLastName(juan), "DELA CRUZ, JUAN JR.");
  // Camel-case from the create payload, and a suffix already inside last_name.
  assert.equal(
    formatEmployeeName({ first_name: "JUAN", last_name: "DELA CRUZ", suffixName: "III" }),
    "JUAN DELA CRUZ III",
  );
  assert.equal(formatEmployeeName(MARIA), "MARIA DELA CRUZ JR.");
  assert.equal(formatEmployeeName({ ...MARIA, suffix_name: "JR." }), "MARIA DELA CRUZ JR.");
});

test("last name format handles missing middle names and suffixes safely", () => {
  assert.equal(formatEmployeeNameByLastName(MARIA), "DELA CRUZ JR., MARIA");
  assert.equal(formatEmployeeNameByLastName({ first_name: "", last_name: "" }), "");
  assert.equal(formatEmployeeNameByLastName(null), "");
});

test("rows without structured fields fall back to full_name", () => {
  const snapshot = { full_name: "SAPUAY, EVELYN" };

  assert.equal(formatEmployeeNameByLastName(snapshot), "SAPUAY, EVELYN");
  assert.equal(employeeNameSortValue(snapshot, "first_name"), "SAPUAY, EVELYN");
  assert.equal(employeeNameSortValue(snapshot, "last_name"), "SAPUAY, EVELYN");
});

test("first name sorts A-Z and Z-A by the given name", () => {
  const people = [MARIA, DAISY, JOHN];

  assert.deepEqual(
    sortByName(people, "first_name", "asc").map((p) => p.first_name),
    ["DAISY GAY", "JOHN PAUL", "MARIA"],
  );
  assert.deepEqual(
    sortByName(people, "first_name", "desc").map((p) => p.first_name),
    ["MARIA", "JOHN PAUL", "DAISY GAY"],
  );
});

test("last name sorts A-Z and Z-A by the surname", () => {
  const people = [MARIA, DAISY, JOHN];

  assert.deepEqual(
    sortByName(people, "last_name", "asc").map((p) => p.last_name),
    ["ASUNCION", "DELA CRUZ JR.", "PAYADKEO ACIERTO"],
  );
  assert.deepEqual(
    sortByName(people, "last_name", "desc").map((p) => p.last_name),
    ["PAYADKEO ACIERTO", "DELA CRUZ JR.", "ASUNCION"],
  );
});

test("sorting does not mutate the source list or employee records", () => {
  const people = [MARIA, DAISY, JOHN];
  const before = [...people];

  sortByName(people, "last_name", "asc");

  assert.deepEqual(people, before);
  assert.equal(people[0], MARIA);
});

test("comparison is case-insensitive and treats equal names as equal", () => {
  assert.equal(
    compareEmployeeNames(
      { first_name: "ana", last_name: "DELA CRUZ" },
      { first_name: "ANA", last_name: "DELA CRUZ" },
      "first_name",
      "desc",
    ),
    0,
  );
});
