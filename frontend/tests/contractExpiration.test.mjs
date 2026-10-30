import test from "node:test";
import assert from "node:assert/strict";

import {
  EXPIRATION_FILTER,
  dateOnlyToUtcMs,
  daysUntil,
  getContractExpiration,
  matchesExpirationFilter,
  philippineToday,
} from "../src/utils/contractExpiration.js";

// The page's worked example: today is October 29, 2026 (Philippine date).
const TODAY = "2026-10-29";

const labelFor = (endDate) => getContractExpiration(endDate, TODAY).label;

test("labels a contract by how many calendar days are left", () => {
  assert.equal(labelFor("2026-10-29"), "Expiring Today");
  assert.equal(labelFor("2026-10-30"), "Expires in 1 Day");
  assert.equal(labelFor("2026-10-31"), "Expires in 2 Days");
  assert.equal(labelFor("2026-11-01"), "Expires in 3 Days");
  assert.equal(labelFor("2026-11-02"), "");
  assert.equal(labelFor("2026-10-28"), "Expired");
});

test("status separates today, the three-day window, and expired", () => {
  assert.equal(getContractExpiration("2026-10-29", TODAY).status, "today");
  assert.equal(getContractExpiration("2026-10-30", TODAY).status, "soon");
  assert.equal(getContractExpiration("2026-11-01", TODAY).status, "soon");
  assert.equal(getContractExpiration("2026-11-02", TODAY).status, "none");
  assert.equal(getContractExpiration("2026-10-28", TODAY).status, "expired");
});

test("a missing or unusable end date never warns", () => {
  for (const value of [null, undefined, "", "   ", "not-a-date", "2026-13-01", "2026-02-30"]) {
    const expiration = getContractExpiration(value, TODAY);

    assert.equal(expiration.status, "none");
    assert.equal(expiration.label, "");
    assert.equal(expiration.days, null);
  }
});

test("the end date is a calendar date, not an instant", () => {
  // A timestamp from the database keeps the day it names — MySQL's midnight
  // UTC value must not become the previous day.
  assert.equal(labelFor("2026-10-29T00:00:00.000Z"), "Expiring Today");
  assert.equal(labelFor("2026-10-30 00:00:00"), "Expires in 1 Day");

  // No local timezone shift: the count is whole days on UTC day boundaries.
  assert.equal(daysUntil("2026-11-01", TODAY), 3);
  assert.equal(daysUntil("2026-10-28", TODAY), -1);
});

test("today is read in Asia/Manila, not the machine's local day", () => {
  // 2026-10-28 17:00 UTC is already 2026-10-29 01:00 in Manila.
  assert.equal(philippineToday(new Date("2026-10-28T17:00:00.000Z")), "2026-10-29");

  // 2026-10-29 15:59 UTC is 2026-10-29 23:59 in Manila; one minute later the
  // Philippine date has rolled over.
  assert.equal(philippineToday(new Date("2026-10-29T15:59:00.000Z")), "2026-10-29");
  assert.equal(philippineToday(new Date("2026-10-29T16:01:00.000Z")), "2026-10-30");
});

test("UTC parsing rejects dates that do not exist", () => {
  assert.equal(dateOnlyToUtcMs("2026-10-29"), Date.UTC(2026, 9, 29));
  assert.equal(dateOnlyToUtcMs("2026-02-30"), null);
});

test("the toolbar filters match the same rules the badges use", () => {
  const expires = (endDate) => getContractExpiration(endDate, TODAY);

  // Expiring Today
  assert.equal(matchesExpirationFilter(expires("2026-10-29"), EXPIRATION_FILTER.TODAY), true);
  assert.equal(matchesExpirationFilter(expires("2026-10-30"), EXPIRATION_FILTER.TODAY), false);

  // Expiring Within 3 Days includes today and days 1–3, not day 4.
  for (const day of ["2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"]) {
    assert.equal(
      matchesExpirationFilter(expires(day), EXPIRATION_FILTER.WITHIN_THREE_DAYS),
      true,
      `${day} should be within three days`,
    );
  }
  assert.equal(
    matchesExpirationFilter(expires("2026-11-02"), EXPIRATION_FILTER.WITHIN_THREE_DAYS),
    false,
  );

  // Expired only covers dates already past.
  assert.equal(matchesExpirationFilter(expires("2026-10-28"), EXPIRATION_FILTER.EXPIRED), true);
  assert.equal(matchesExpirationFilter(expires("2026-10-29"), EXPIRATION_FILTER.EXPIRED), false);

  // Not Expiring Soon is the absence of any warning — expired contracts stay
  // under their own filter.
  assert.equal(matchesExpirationFilter(expires("2026-11-02"), EXPIRATION_FILTER.NOT_EXPIRING), true);
  assert.equal(matchesExpirationFilter(expires(""), EXPIRATION_FILTER.NOT_EXPIRING), true);
  assert.equal(matchesExpirationFilter(expires("2026-10-28"), EXPIRATION_FILTER.NOT_EXPIRING), false);
  assert.equal(matchesExpirationFilter(expires("2026-10-29"), EXPIRATION_FILTER.NOT_EXPIRING), false);

  // No filter selected keeps every contract.
  assert.equal(matchesExpirationFilter(expires("2026-10-28"), ""), true);
  assert.equal(matchesExpirationFilter(expires(""), ""), true);
});
