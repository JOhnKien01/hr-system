import assert from "node:assert/strict";
import test from "node:test";

import {
  assignmentPeriods,
  buildHistoryIndex,
  buildPositions,
  buildRecommendations,
  formatMonthSpan,
  normalizeTitle,
  titlesEquivalent,
  titlesMatch,
  titlesRelated,
} from "../src/utils/positionHistory.js";

const units = [
  {
    code: "OU-OSEC",
    name: "Office of the Secretary",
    plantillaItems: [
      {
        id: 101,
        itemNumber: "OSEC-DOTrB-ADOF3-001-2026",
        positionTitle: "Administrative Officer III",
        status: "Occupied",
        personnelName: "Maria Santos",
        levelName: "Technical",
        levelCode: "T",
      },
      {
        id: 102,
        itemNumber: "OSEC-DOTrB-ADOF3-002-2026",
        positionTitle: "Administrative Officer III",
        status: "Vacant",
      },
      {
        id: 103,
        itemNumber: "OSEC-DOTrB-RO2-003-2026",
        positionTitle: "Records Officer II",
        status: "Vacant",
      },
      {
        id: 104,
        itemNumber: "OSEC-DOTrB-HRMO2-004-2026",
        positionTitle: "Human Resource Management Officer II",
        status: "Vacant",
      },
    ],
  },
  {
    code: "OU-R1",
    name: "Region I",
    plantillaItems: [
      {
        id: 105,
        itemNumber: "OSEC-DOTrB-ADOF3-005-2026",
        positionTitle: "Administrative Officer III",
        status: "Occupied",
        personnelName: "Ana Reyes",
      },
    ],
  },
];

const employees = [
  {
    employee_id: 1,
    first_name: "Maria",
    last_name: "Santos",
    plantilla_item_no: "OSEC-DOTrB-ADOF3-001-2026",
    employment_status_name: "Permanent",
    salary_grade: 16,
    place_name: "Administrative Division",
    operating_unit_name: "Office of the Secretary",
  },
  {
    employee_id: 2,
    first_name: "Jose",
    last_name: "Cruz",
    plantilla_item_no: "OSEC-DOTrB-ADOF3-002-2026",
    archived_at: "2023-01-05",
    operating_unit_name: "Office of the Secretary",
  },
  {
    employee_id: 3,
    first_name: "Pedro",
    last_name: "Lopez",
    plantilla_item_no: "OSEC-DOTrB-HRMO2-004-2026",
    employment_status_name: "Permanent",
    operating_unit_name: "Office of the Secretary",
  },
  {
    employee_id: 4,
    first_name: "Ana",
    last_name: "Reyes",
    plantilla_item_no: "OSEC-DOTrB-ADOF3-005-2026",
    employment_status_name: "Permanent",
    operating_unit_name: "Region I",
  },
  {
    employee_id: 5,
    first_name: "Liza",
    last_name: "Mendoza",
    plantilla_item_no: "OSEC-DOTrB-HRMO2-004-2026",
    employment_status_name: "Permanent",
    operating_unit_name: "Office of the Secretary",
  },
];

const recordsByEmployee = {
  1: [
    {
      service_record_id: 1,
      date_from: "2025-01-01",
      date_to: null,
      designation: "Administrative Officer III",
      station: "Office of the Secretary",
      status: "Permanent",
    },
  ],
  2: [
    {
      service_record_id: 2,
      date_from: "2020-01-01",
      date_to: "2022-12-31",
      designation: "Administrative Officer III",
      station: "Office of the Secretary",
      status: "Permanent",
    },
    {
      service_record_id: 3,
      date_from: "2021-01-01",
      date_to: "2021-12-31",
      designation: "Administrative Officer III",
      station: "Office of the Secretary",
      status: "Permanent",
    },
  ],
  3: [
    {
      service_record_id: 4,
      date_from: "2019-01-01",
      date_to: "2020-12-31",
      designation: "Records Officer II",
      station: "Records Division",
      status: "Permanent",
    },
  ],
  4: [
    {
      service_record_id: 5,
      date_from: "2023-06-01",
      date_to: null,
      designation: "Administrative Officer III",
      station: "Region I",
      status: "Permanent",
    },
  ],
  5: [
    {
      service_record_id: 6,
      date_from: "2018-01-01",
      date_to: "2019-12-31",
      designation: "Administrative Officer III",
      station: "Region I",
      status: "Permanent",
    },
  ],
};

const now = new Date("2026-11-09T00:00:00Z");
const positions = buildPositions({ units, employees });
const historyByKey = buildHistoryIndex({
  positions,
  employees,
  recordsByEmployee,
  now,
});

const positionByItem = (itemNumber) =>
  positions.find((position) => position.itemNumber === itemNumber);

test("title helpers separate exact, equivalent, and related designations", () => {
  assert.equal(normalizeTitle(" Administrative Officer III "), "administrative officer iii");
  assert.equal(titlesMatch("Administrative Officer III", "administrative officer iii"), true);
  assert.equal(titlesEquivalent("Administrative Officer III", "Administrative Officer II"), true);
  assert.equal(
    titlesRelated("Human Resource Management Officer II", "Human Resource Management Assistant"),
    true,
  );
  assert.equal(titlesRelated("Security Officer II", "Administrative Officer II"), false);
});

test("positions keep each plantilla item distinct even when titles repeat", () => {
  assert.equal(positions.length, 5);

  const occupied = positionByItem("OSEC-DOTrB-ADOF3-001-2026");
  const vacant = positionByItem("OSEC-DOTrB-ADOF3-002-2026");
  const secondVacant = positionByItem("OSEC-DOTrB-ADOF3-005-2026");

  assert.equal(occupied.currentHolder.employeeId, 1);
  assert.equal(occupied.salaryGrade, 16);
  assert.equal(occupied.status, "Occupied");
  assert.equal(vacant.status, "Vacant");
  assert.equal(vacant.currentHolder, null);
  assert.equal(secondVacant.currentHolder.employeeId, 4);
  assert.notEqual(occupied.key, vacant.key);
});

test("a current holder is reported separately from previous holders", () => {
  const history = historyByKey.get(positionByItem("OSEC-DOTrB-ADOF3-001-2026").key);

  assert.equal(history.currentHolder.employeeId, 1);
  assert.equal(history.currentHolder.startDate, "2025-01-01");
  assert.equal(history.currentHolder.endDate, null);
  assert.equal(history.previousCount, 0);
});

test("archived holders are matched by their recorded plantilla item, not copied onto siblings", () => {
  const siblingHistory = historyByKey.get(positionByItem("OSEC-DOTrB-ADOF3-001-2026").key);
  const ownHistory = historyByKey.get(positionByItem("OSEC-DOTrB-ADOF3-002-2026").key);

  assert.equal(siblingHistory.previousCount, 0);
  assert.equal(ownHistory.previousCount, 1);
  assert.equal(ownHistory.previousHolders[0].employeeId, 2);
  assert.equal(ownHistory.previousHolders[0].confidence, "probable");
  // Overlapping rows for one employee collapse into one holder entry.
  assert.equal(ownHistory.previousHolders[0].startDate, "2020-01-01");
  assert.equal(ownHistory.previousHolders[0].endDate, "2022-12-31");
});

test("a unique title establishes a previous holder and an ongoing vacancy", () => {
  const history = historyByKey.get(positionByItem("OSEC-DOTrB-RO2-003-2026").key);

  assert.equal(history.currentHolder, null);
  assert.equal(history.previousCount, 1);
  assert.equal(history.previousHolders[0].employeeId, 3);
  assert.equal(history.previousHolders[0].endDate, "2020-12-31");
  assert.equal(history.previousHolders[0].confidence, "title");
  assert.equal(history.vacantPeriods.length, 1);
  assert.equal(history.vacantPeriods[0].from, "2021-01-01");
  assert.equal(history.vacantPeriods[0].ongoing, true);
});

test("station evidence attributes a shared title to the right unit, and gaps are measured", () => {
  const history = historyByKey.get(positionByItem("OSEC-DOTrB-ADOF3-005-2026").key);

  assert.equal(history.currentHolder.employeeId, 4);
  assert.equal(history.previousCount, 1);
  assert.equal(history.previousHolders[0].employeeId, 5);
  assert.equal(history.previousHolders[0].confidence, "probable");
  assert.equal(history.vacantPeriods.length, 1);
  assert.equal(history.vacantPeriods[0].from, "2020-01-01");
  assert.equal(history.vacantPeriods[0].to, "2023-05-31");
});

test("overlapping service records stay distinct periods but collapse into one holder entry", () => {
  const periods = assignmentPeriods(recordsByEmployee[2]);
  assert.equal(periods.length, 2);
  assert.equal(periods[0].start.toISOString().slice(0, 10), "2020-01-01");
  assert.equal(periods[0].end.toISOString().slice(0, 10), "2022-12-31");
  assert.equal(periods[1].start.toISOString().slice(0, 10), "2021-01-01");
  assert.equal(periods[1].end.toISOString().slice(0, 10), "2021-12-31");
});

test("missing dates are labelled, never fabricated", () => {
  const undatedPosition = {
    key: "plantilla:999",
    plantillaId: 999,
    itemNumber: "OSEC-DOTrB-RO2-999-2026",
    positionTitle: "Records Officer II",
    titleKey: normalizeTitle("Records Officer II"),
    operatingUnit: "Records Division",
    placeName: null,
    salaryGrade: null,
    status: "Vacant",
    currentHolder: null,
  };

  const undatedHistory = buildHistoryIndex({
    positions: [undatedPosition],
    employees: [
      {
        employee_id: 9,
        first_name: "No",
        last_name: "Dates",
        plantilla_item_no: "OSEC-DOTrB-RO2-999-2026",
        operating_unit_name: "Records Division",
      },
    ],
    recordsByEmployee: {
      9: [
        {
          service_record_id: 91,
          date_from: null,
          date_to: null,
          designation: "Records Officer II",
          station: "Records Division",
        },
      ],
    },
    now,
  }).get(undatedPosition.key);

  assert.equal(undatedHistory.previousCount, 1);
  assert.equal(undatedHistory.previousHolders[0].startDate, null);
  assert.equal(undatedHistory.previousHolders[0].endDate, null);
  assert.equal(undatedHistory.vacantPeriods.length, 0);
  assert.match(undatedHistory.incomplete.join(" "), /no recorded start date/i);
});

test("recommendations rank exact, equivalent, then related experience and exclude the current holder", () => {
  const recommendationPosition = {
    key: "plantilla:104",
    plantillaId: 104,
    itemNumber: "OSEC-DOTrB-HRMO2-004-2026",
    positionTitle: "Human Resource Management Officer II",
    titleKey: normalizeTitle("Human Resource Management Officer II"),
    operatingUnit: "Office of the Secretary",
    placeName: null,
    salaryGrade: null,
    status: "Occupied",
    currentHolder: { employeeId: 10, fullName: "Current Holder" },
  };

  const recommendationEmployees = [
    { employee_id: 10, first_name: "Current", last_name: "Holder" },
    { employee_id: 11, first_name: "Ana", last_name: "Exact" },
    { employee_id: 12, first_name: "Ben", last_name: "Equivalent" },
    { employee_id: 13, first_name: "Carla", last_name: "Related" },
    { employee_id: 14, first_name: "Dan", last_name: "Unrelated" },
  ];

  const recommendationRecords = {
    10: [
      {
        service_record_id: 100,
        date_from: "2024-01-01",
        date_to: null,
        designation: "Human Resource Management Officer II",
      },
    ],
    11: [
      {
        service_record_id: 101,
        date_from: "2018-01-01",
        date_to: "2019-12-31",
        designation: "Human Resource Management Officer II",
        station: "Human Resource Management Section",
      },
    ],
    12: [
      {
        service_record_id: 102,
        date_from: "2020-01-01",
        date_to: "2022-12-31",
        designation: "Human Resource Management Officer III",
        station: "Human Resource Management Section",
      },
    ],
    13: [
      {
        service_record_id: 103,
        date_from: "2021-01-01",
        date_to: "2023-06-30",
        designation: "Human Resource Management Assistant",
        station: "Human Resource Management Section",
      },
    ],
    14: [
      {
        service_record_id: 104,
        date_from: "2020-01-01",
        date_to: "2021-12-31",
        designation: "Security Officer II",
      },
    ],
  };

  const recommendations = buildRecommendations({
    position: recommendationPosition,
    employees: recommendationEmployees,
    recordsByEmployee: recommendationRecords,
    positions: [recommendationPosition],
    now,
  });

  assert.deepEqual(
    recommendations.map((recommendation) => recommendation.category),
    ["exact", "equivalent", "related"],
  );
  assert.deepEqual(
    recommendations.map((recommendation) => recommendation.employeeId),
    [11, 12, 13],
  );
  assert.match(recommendations[0].reason, /exact position title/i);
  assert.match(recommendations[1].reason, /equivalent position title/i);
  assert.match(recommendations[2].reason, /related designation/i);
  assert.equal(recommendations[0].relevantExperience, "2 yrs");
  assert.equal(recommendations[1].relevantExperience, "3 yrs");
  assert.equal(recommendations[0].lastAssignment.designation, "Human Resource Management Officer II");
  assert.ok(!recommendations.some((recommendation) => recommendation.employeeId === 10));
  assert.ok(!recommendations.some((recommendation) => recommendation.employeeId === 14));
});

test("duration formatting never invents experience", () => {
  assert.equal(formatMonthSpan(null), null);
  assert.equal(formatMonthSpan(Number.NaN), null);
  assert.equal(formatMonthSpan(0), "Less than a month");
  assert.equal(formatMonthSpan(12), "1 yr");
  assert.equal(formatMonthSpan(27), "2 yrs 3 mos");
});
