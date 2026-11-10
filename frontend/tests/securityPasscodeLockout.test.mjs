import test from "node:test";
import assert from "node:assert/strict";

import { formatLockoutCountdown } from "../src/utils/securityPasscode.js";

test("lockout countdown formats minutes:seconds", () => {
  assert.equal(formatLockoutCountdown(899), "14:59");
  assert.equal(formatLockoutCountdown(900), "15:00");
  assert.equal(formatLockoutCountdown(65), "1:05");
  assert.equal(formatLockoutCountdown(60), "1:00");
  assert.equal(formatLockoutCountdown(9), "0:09");
});

test("lockout countdown never goes below zero", () => {
  assert.equal(formatLockoutCountdown(0), "0:00");
  assert.equal(formatLockoutCountdown(-5), "0:00");
  assert.equal(formatLockoutCountdown(), "0:00");
});
