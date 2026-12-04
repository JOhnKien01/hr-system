// Client-side days-present fallback (used when the attendance endpoint is
// unavailable). Mirrors backend/utils/leaveAttendance.js.
import test from "node:test";
import assert from "node:assert/strict";

import { localAttendance } from "../src/utils/leaveAttendance.js";

const row = (period, vl = 0, sl = 0, vlText = null, slText = null) => ({
  period,
  vlAbsWithPay: vl,
  slAbsWithPay: sl,
  vlAbsWithoutPay: vlText,
  slAbsWithoutPay: slText,
});

test("a month with no recorded absence earns the 30.00-day baseline", () => {
  const result = localAttendance({ startDate: "2026-12-01", endDate: "2026-12-31" });
  assert.equal(result.calendarDays, 31);
  assert.equal(result.daysPresent, 30);
  assert.equal(result.tableIIICredit, 1.25);
  assert.equal(result.verified, true);
});

test("recorded absences are deducted from the calendar span", () => {
  const result = localAttendance({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    rows: [row("2026-09", 2), row("2026-09", 0, 2.5)],
  });
  assert.equal(result.leaveDays, 4.5);
  assert.equal(result.daysPresent, 25.5);
  assert.equal(result.tableIIICredit, 1.063);
  assert.equal(result.verified, true);
});

test("rows from another month are ignored", () => {
  const result = localAttendance({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    rows: [row("2026-08", 5)],
  });
  assert.equal(result.daysPresent, 30);
});

test("numeric LWOP text is a day count", () => {
  const result = localAttendance({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    rows: [row("2026-09", 0, 0, "2")],
  });
  assert.equal(result.daysPresent, 28);
  assert.equal(result.verified, true);
});

test("a text LWOP remark cannot be deducted and is reported", () => {
  const result = localAttendance({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    rows: [row("2026-09", 1, 0, "LWOP")],
  });
  assert.equal(result.daysPresent, 29);
  assert.equal(result.verified, false);
  assert.match(result.notes.join(" "), /could not be deducted/i);
});

test("a value between Table III entries is never rounded", () => {
  const result = localAttendance({
    startDate: "2026-09-01",
    endDate: "2026-09-30",
    rows: [row("2026-09", 0.25)],
  });
  assert.equal(result.daysPresent, 29.75);
  assert.equal(result.tableIIICredit, null);
  assert.equal(result.verified, false);
});

test("a leave record outside the covered period is not deducted", () => {
  const result = localAttendance({
    startDate: "2026-12-16",
    endDate: "2026-12-31",
    rows: [
      {
        period: "2026-12",
        vlAbsWithPay: 5,
        slAbsWithPay: 0,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-05",
      },
      { period: "2026-12", vlAbsWithPay: 2, slAbsWithPay: 0 },
    ],
  });
  assert.equal(result.leaveDays, 2);
  assert.equal(result.daysPresent, 14);
  assert.equal(result.entryCount, 1);
});

test("an invalid period reports no figure", () => {
  const result = localAttendance({ startDate: "2026-09-30", endDate: "2026-09-01" });
  assert.equal(result.daysPresent, null);
  assert.equal(result.verified, false);
});
