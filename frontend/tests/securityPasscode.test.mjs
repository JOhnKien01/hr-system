// The Security Passcode is an alphanumeric unlock code: 8–32 characters,
// letters and digits only, at least one of each, and no repeated, sequential
// or common-word values. The backend enforces the same rules in
// backend/utils/passcodePolicy.js — these tests pin the client-side copy.
import test from "node:test";
import assert from "node:assert/strict";

import {
  SECURITY_PASSCODE_MIN_LENGTH,
  SECURITY_PASSCODE_MAX_LENGTH,
  securityPasscodeChecks,
  validateSecurityPasscode,
  validateSecurityPasscodeConfirmation,
} from "../src/utils/securityPasscode.js";

test("the policy is 8–32 alphanumeric characters", () => {
  assert.equal(SECURITY_PASSCODE_MIN_LENGTH, 8);
  assert.equal(SECURITY_PASSCODE_MAX_LENGTH, 32);

  assert.equal(validateSecurityPasscode("Hris20261"), "");
  assert.equal(validateSecurityPasscode("abc1234"), "Security Passcode must be at least 8 characters.");
  assert.equal(
    validateSecurityPasscode("a1".repeat(17)),
    "Security Passcode must be no more than 32 characters.",
  );
});

test("letters and numbers only, with at least one of each", () => {
  assert.equal(
    validateSecurityPasscode("Hris2026!"),
    "Security Passcode can contain letters and numbers only.",
  );
  assert.equal(
    validateSecurityPasscode("abcdefgh"),
    "Security Passcode must include at least one letter and one number.",
  );
});

test("trivial values are rejected", () => {
  // A single repeated character can never include both a letter and a number.
  assert.equal(
    validateSecurityPasscode("aaaaaaaa"),
    "Security Passcode must include at least one letter and one number.",
  );
  assert.equal(
    validateSecurityPasscode("Hris1234"),
    "Security Passcode must not be a keyboard or alphabet sequence.",
  );
  assert.equal(
    validateSecurityPasscode("myPassword1"),
    "Security Passcode must not be a common word.",
  );
});

test("confirmations must match", () => {
  assert.equal(validateSecurityPasscodeConfirmation("Hris20261", "Hris20261"), "");
  assert.equal(
    validateSecurityPasscodeConfirmation("Hris20261", "Hris20262"),
    "Confirmation does not match the Security Passcode.",
  );
});

test("the checklist mirrors the validator", () => {
  const metLabels = (value) =>
    securityPasscodeChecks(value)
      .filter((item) => item.met)
      .map((item) => item.label);

  assert.deepEqual(metLabels("Hris20261"), [
    "At least 8 characters",
    "No more than 32 characters",
    "Letters and numbers only",
    "At least one letter and one number",
    "Not sequential or a common word",
  ]);
  assert.deepEqual(metLabels(""), []);
});
