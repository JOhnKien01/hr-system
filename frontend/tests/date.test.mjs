import test from "node:test";
import assert from "node:assert/strict";

import { formatDisplayDate, formatInstantDate } from "../src/utils/date.js";

test("formatDisplayDate keeps a business date on its own day (UTC-pinned)", () => {
  assert.equal(formatDisplayDate("2011-06-01"), "June 1, 2011");
  assert.equal(formatDisplayDate(""), "");
});

test("formatInstantDate renders the Philippine day of an instant", () => {
  // 2026-10-22 02:00 Manila = 2026-10-21 18:00Z — the UTC day is a day earlier.
  assert.equal(
    formatInstantDate("2026-10-21T18:00:00.000Z"),
    "October 22, 2026",
  );
  // 2026-10-22 20:00 Manila = 2026-10-22 12:00Z.
  assert.equal(
    formatInstantDate("2026-10-22T12:00:00.000Z"),
    "October 22, 2026",
  );
  assert.equal(formatInstantDate(""), "");
  assert.equal(formatInstantDate("not-a-date"), "not-a-date");
});
