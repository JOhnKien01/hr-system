import test from "node:test";
import assert from "node:assert/strict";

import {
  TABLE_III,
  TABLE_III_ENTRY_COUNT,
  daysPresentKey,
  isTableIIIDaysPresent,
  tableIIICredit,
} from "../src/utils/tableIII.js";
import {
  STANDARD_MONTHLY_CREDIT,
  calendarDaysInRange,
  computeLeaveCredit,
  daysPresentError,
  rangeError,
  rangeLabel,
  rangesOverlap,
} from "../src/utils/leaveCredit.js";

test("Table III ships all 61 entries, from 30.00 down to 0.00", () => {
  assert.equal(TABLE_III_ENTRY_COUNT, 61);
  assert.equal(Object.keys(TABLE_III).length, 61);
  assert.equal(daysPresentKey(30), "30.00");
  assert.equal(daysPresentKey(0), "0.00");
  // Every key is a half-day step with three-decimal precision in the value.
  for (const [key, credit] of Object.entries(TABLE_III)) {
    assert.match(key, /^\d{1,2}\.(00|50)$/, `key ${key}`);
    assert.ok(Number.isFinite(credit), `value ${key}`);
    assert.equal(Number(credit.toFixed(3)), credit, `precision ${key}`);
  }
});

test("the documented sample values are exact", () => {
  const samples = {
    30: 1.25,
    29.5: 1.229,
    29: 1.208,
    28.5: 1.188,
    27: 1.125,
    24: 1.0,
    20: 0.833,
    15: 0.625,
    10: 0.417,
    5: 0.208,
    1: 0.042,
    0.5: 0.021,
    0: 0,
  };
  for (const [days, credit] of Object.entries(samples)) {
    assert.equal(tableIIICredit(Number(days)), credit, `days ${days}`);
  }
});

test("a days-present value with no reference entry is rejected, not rounded", () => {
  assert.equal(tableIIICredit(24.25), null);
  assert.equal(isTableIIIDaysPresent(24.25), false);
  assert.equal(daysPresentKey(30.5), null);
  assert.equal(daysPresentKey(-0.5), null);
  assert.match(daysPresentError(24.25), /0\.50-day increments/);
  assert.match(daysPresentError(31), /between 0\.00 and 30\.00/);
  assert.equal(daysPresentError(24.5), null);
  assert.equal(daysPresentError(""), null);
});

test("the covered period is inclusive and ordered inside one month", () => {
  assert.equal(calendarDaysInRange("2026-09-01", "2026-09-30"), 30);
  assert.equal(calendarDaysInRange("2026-09-01", "2026-09-01"), 1);
  assert.equal(calendarDaysInRange("2026-02-28", "2026-03-01"), 2);
  assert.equal(calendarDaysInRange("2026-09-30", "2026-09-01"), null);
  assert.equal(rangeError("2026-09-30", "2026-09-01"), "The end date cannot be earlier than the start date.");
  assert.equal(
    rangeError("2026-09-01", "2026-10-01"),
    "The covered period must start and end in the same month."
  );
  assert.equal(rangeError("", ""), null);
  assert.equal(rangeLabel("2026-09-01", "2026-09-30"), "Sep 1 – 30, 2026");
});

test("overlapping credited periods are detected", () => {
  assert.equal(rangesOverlap("2026-09-01", "2026-09-30", "2026-09-15", "2026-10-15"), true);
  assert.equal(rangesOverlap("2026-09-01", "2026-09-30", "2026-09-30", "2026-10-30"), true);
  assert.equal(rangesOverlap("2026-09-01", "2026-09-15", "2026-09-16", "2026-09-30"), false);
  assert.equal(rangesOverlap("2026-09-01", "2026-09-30", "", ""), false);
});

test("Table III applies only when the employee has no VL credit left", () => {
  const noCredits = computeLeaveCredit({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    daysPresent: "24",
    vlBalanceBefore: 0,
  });
  assert.equal(noCredits.eligible, true);
  assert.equal(noCredits.credit, 1.0);
  assert.equal(noCredits.vlEarned, 1.0);
  assert.equal(noCredits.calendarDays, 30);

  const withCredits = computeLeaveCredit({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    daysPresent: "24",
    vlBalanceBefore: 2.5,
  });
  assert.equal(withCredits.eligible, false);
  assert.equal(withCredits.credit, 1.0);
  // Earned is the Table III reference credit for the covered days; the fixed
  // monthly credit is no longer used.
  assert.equal(withCredits.vlEarned, 1.0);

  // No confirmed days present: nothing is assumed from the calendar.
  const noDays = computeLeaveCredit({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    daysPresent: "",
    vlBalanceBefore: 0,
  });
  assert.equal(noDays.credit, null);
  assert.equal(noDays.vlEarned, null);
});
