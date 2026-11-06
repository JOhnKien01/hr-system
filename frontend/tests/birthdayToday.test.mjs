import assert from "node:assert/strict";
import test from "node:test";

import {
  isBirthdayOnDate,
  parseBirthdayDate,
} from "../src/utils/birthdayDates.js";

// Local calendar parts, exactly as the calendar compares them (no timezone
// conversion, no birth year).
const TODAY = { month: 10, day: 5 };

const entries = [
  { name: "ANA", bd: parseBirthdayDate("November 5") },
  { name: "BEN", bd: parseBirthdayDate("November 5") },
  { name: "CARA", bd: parseBirthdayDate("November 6") },
  { name: "DAN", bd: parseBirthdayDate("") },
  { name: "EVE", bd: parseBirthdayDate("Not a date") },
];

test("parses the existing Month Day birthday strings", () => {
  assert.deepEqual(parseBirthdayDate("November 5"), { month: 10, day: 5 });
  assert.deepEqual(parseBirthdayDate(" January 31 "), { month: 0, day: 31 });
  assert.equal(parseBirthdayDate(""), null);
  assert.equal(parseBirthdayDate("Nov 5"), null);
  assert.equal(parseBirthdayDate("Smarch 5"), null);
  assert.equal(parseBirthdayDate(null), null);
});

test("matching ignores the birth year", () => {
  // The parsed birthday has no year at all; only month and day are compared.
  assert.equal(isBirthdayOnDate({ month: 10, day: 5 }, TODAY), true);
  assert.equal(isBirthdayOnDate({ month: 10, day: 5, year: 1990 }, TODAY), true);
});

test("all employees sharing today's birthday are detected", () => {
  const today = entries.filter(({ bd }) => isBirthdayOnDate(bd, TODAY));
  assert.deepEqual(today.map((entry) => entry.name), ["ANA", "BEN"]);
});

test("other days, missing birthdays and invalid dates are not today", () => {
  assert.equal(isBirthdayOnDate(parseBirthdayDate("November 6"), TODAY), false);
  assert.equal(isBirthdayOnDate(parseBirthdayDate("December 5"), TODAY), false);
  assert.equal(isBirthdayOnDate(null, TODAY), false);
  assert.equal(isBirthdayOnDate(parseBirthdayDate(""), TODAY), false);

  const rest = entries.filter(({ bd }) => !isBirthdayOnDate(bd, TODAY));
  assert.deepEqual(rest.map((entry) => entry.name), ["CARA", "DAN", "EVE"]);
});
