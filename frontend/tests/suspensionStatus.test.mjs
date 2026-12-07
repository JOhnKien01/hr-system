import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  formatSuspensionDuration,
  getSuspensionStatus,
  isActiveSuspension,
  suspensionStatusByServiceRecord,
  suspensionStatusClass,
} from "../src/utils/suspensionStatus.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const source = (relativePath) =>
  fs.readFileSync(path.resolve(testDirectory, relativePath), "utf8");

const TODAY = "2026-11-21";

test("active suspension access follows lifecycle status and inclusive dates", () => {
  assert.equal(
    isActiveSuspension(
      { start_date: "2026-11-01", end_date: TODAY, status: "ACTIVE" },
      TODAY,
    ),
    true,
  );
  assert.equal(
    isActiveSuspension(
      { start_date: "2026-11-01", end_date: null, status: null, removed_at: null },
      TODAY,
    ),
    true,
  );
  assert.equal(
    isActiveSuspension(
      { start_date: "2026-11-22", end_date: null, status: "ACTIVE" },
      TODAY,
    ),
    false,
  );
  assert.equal(
    isActiveSuspension(
      { start_date: "2026-11-01", end_date: "2026-11-20", status: "ACTIVE" },
      TODAY,
    ),
    false,
  );
  assert.equal(
    isActiveSuspension(
      { start_date: "2026-11-01", end_date: "2026-11-30", status: "SERVED" },
      TODAY,
    ),
    false,
  );
  assert.equal(
    isActiveSuspension(
      { start_date: "2026-11-01", end_date: "2026-11-30", status: "LIFTED" },
      TODAY,
    ),
    false,
  );
  assert.equal(
    isActiveSuspension(
      { start_date: "2026-11-01", end_date: null, status: "ACTIVE", removed_at: "2026-11-20" },
      TODAY,
    ),
    false,
  );
});

test("a persisted SERVED / LIFTED status wins over any date derivation", () => {
  const live = { start_date: "2026-11-01", end_date: "2026-11-30" };
  assert.equal(getSuspensionStatus({ ...live, status: "SERVED" }, TODAY), "Served");
  assert.equal(getSuspensionStatus({ ...live, status: "LIFTED" }, TODAY), "Lifted");
  // A lift date in the future still reads Lifted, never Pending/Active.
  assert.equal(
    getSuspensionStatus(
      { start_date: "2026-12-01", end_date: "2026-12-31", status: "LIFTED" },
      TODAY,
    ),
    "Lifted",
  );
});

test("a stale stored ACTIVE never hides a passed end date", () => {
  assert.equal(
    getSuspensionStatus(
      { start_date: "2026-10-01", end_date: "2026-11-20", status: "ACTIVE" },
      TODAY,
    ),
    "Served",
    "the hourly sweep persists Served; until it runs the dates still win",
  );
  assert.equal(
    getSuspensionStatus(
      { start_date: "2026-11-01", end_date: "2026-11-30", status: "ACTIVE" },
      TODAY,
    ),
    "Active",
  );
});

test("a removed suspension uses persisted status as the single source of truth", () => {
  const row = {
    start_date: "2026-12-01",
    end_date: "2026-12-31",
    removed_at: "2026-11-20T00:00:00Z",
  };
  assert.equal(getSuspensionStatus({ ...row, status: "LIFTED" }, TODAY), "Lifted");
  assert.equal(getSuspensionStatus({ ...row, status: "SERVED" }, TODAY), "Served");
  assert.equal(
    getSuspensionStatus(row, TODAY),
    "Served",
    "legacy removed rows without a terminal status default to Served",
  );
});

test("a row without a start date is No Record instead of a guessed status", () => {
  assert.equal(getSuspensionStatus({ start_date: null, end_date: null }, TODAY), "No Record");
});

test("a future open-ended suspension is Pending, not Active", () => {
  // Ordering matters: the old check treated a missing end date as Active
  // before looking at the start date.
  assert.equal(getSuspensionStatus({ start_date: "2026-12-01", end_date: null }, TODAY), "Pending");
  assert.equal(
    getSuspensionStatus({ start_date: "2026-12-01", end_date: "2026-12-10" }, TODAY),
    "Pending",
  );
});

test("a started suspension without an end date is Active until one is recorded", () => {
  assert.equal(getSuspensionStatus({ start_date: "2026-11-01", end_date: null }, TODAY), "Active");
});

test("the end date is inclusive: ending today is still Active", () => {
  assert.equal(
    getSuspensionStatus({ start_date: "2026-11-01", end_date: TODAY }, TODAY),
    "Active",
  );
});

test("only a passed end date makes the suspension Served", () => {
  assert.equal(
    getSuspensionStatus({ start_date: "2026-10-01", end_date: "2026-11-20" }, TODAY),
    "Served",
  );
});

test("suspension duration is complete calendar months plus remaining days", () => {
  // Dec 2, 2026 -> Jan 2, 2027: one complete month, zero remaining days.
  assert.equal(formatSuspensionDuration("2026-12-02", "2027-01-02"), "1 month");
  // Dec 2, 2026 -> Jan 5, 2027: one complete month plus three elapsed days.
  assert.equal(formatSuspensionDuration("2026-12-02", "2027-01-05"), "1 month and 3 days");
  // Nov 1 -> Nov 5 is four elapsed days.
  assert.equal(formatSuspensionDuration("2026-11-01", "2026-11-05"), "4 days");
  // Same start and end: no elapsed time.
  assert.equal(formatSuspensionDuration("2026-11-01", "2026-11-01"), "0 days");
  // Feb 1 -> Mar 2: one complete month plus one elapsed day.
  assert.equal(formatSuspensionDuration("2026-02-01", "2026-03-02"), "1 month and 1 day");
  // Jan 1 -> Mar 10: two complete months plus nine elapsed days.
  assert.equal(formatSuspensionDuration("2026-01-01", "2026-03-10"), "2 months and 9 days");
  assert.equal(formatSuspensionDuration("2026-11-01", null), "");
  assert.equal(formatSuspensionDuration("2026-11-10", "2026-11-01"), "");
});

test("status classes are kebab-cased slugs", () => {
  assert.equal(suspensionStatusClass("No Record"), "no-record");
  assert.equal(suspensionStatusClass("Served"), "served");
  assert.equal(suspensionStatusClass("Lifted"), "lifted");
});

test("statuses map to service-record entries by the stored record id only", () => {
  const map = suspensionStatusByServiceRecord(
    [
      { suspension_id: 1, service_record_id: 41, start_date: "2026-10-01", end_date: "2026-10-05" },
      { suspension_id: 2, service_record_id: 42, start_date: "2026-11-01", end_date: null },
      { suspension_id: 3, service_record_id: null, start_date: "2026-10-01", end_date: "2026-10-05" },
      null,
    ],
    TODAY,
  );

  assert.deepEqual(map, { 41: "Served", 42: "Active" });
  assert.equal(Object.keys(map).length, 2, "rows without a link are skipped");
});

test("the Suspension tab owns the status pill and the Service Record keeps the rows", () => {
  const suspensionSource = source("../src/components/employees/Suspension.jsx");
  const tableSource = source("../src/components/service-records/ServiceRecordTable.jsx");
  const pageSource = source("../src/pages/ServiceRecord.jsx");
  const css = source("../src/styles/components/Suspension.css");

  assert.match(suspensionSource, /getSuspensionStatus/);
  assert.doesNotMatch(suspensionSource, /if \(!end\) \{[\s\S]*return "Active"/);
  assert.match(suspensionSource, /canDelete/);
  // The Service Record row shows the period, duration and remarks only; the
  // status pill lives in the Suspension tab.
  assert.match(tableSource, /service-suspension-row/);
  assert.doesNotMatch(tableSource, /suspensionStatusByRecordId|suspensionStatusClass/);
  assert.match(pageSource, /getSuspensions/);
  // Pill metrics match the Service Record module's status badges.
  assert.match(css, /padding: 5px 12px;/);
  assert.match(css, /border-radius: 999px;/);
});
