import test from "node:test";
import assert from "node:assert/strict";

import {
  TONE,
  registrationOutcome,
  resendOutcome,
  verificationOutcome,
} from "../src/utils/registrationStatus.js";

// The sign-in page must never paint a successful account creation in the red
// error style: "created" and "verified" are different outcomes.

test("a registration with the code sent is PENDING, not an error and not a success", () => {
  const status = registrationOutcome({ emailSent: true, pending: true, email: "a@b.com" });
  assert.equal(status.tone, TONE.pending);
  assert.equal(status.needsVerification, true);
  assert.equal(status.email, "a@b.com");
  assert.ok(!/error|failed/i.test(status.title));
});

test("a registration whose mail failed is a WARNING with a retry path", () => {
  const status = registrationOutcome({ emailSent: false, pending: true, email: "a@b.com" });
  assert.equal(status.tone, TONE.warning);
  assert.equal(status.needsVerification, true);
  assert.match(status.message, /resend/i);
});

test("verification success still waits for admin approval", () => {
  const status = verificationOutcome("a@b.com");
  assert.equal(status.tone, TONE.pending);
  assert.equal(status.needsVerification, false);
  assert.match(status.message, /sign in/i);
  assert.match(status.message, /administrator/i);
});

test("a resend confirms the new code was sent", () => {
  const status = resendOutcome("a@b.com");
  assert.equal(status.tone, TONE.success);
  assert.equal(status.needsVerification, true);
  assert.equal(status.email, "a@b.com");
});

test("no registration outcome is ever rendered with the error tone", () => {
  const outcomes = [
    registrationOutcome({ emailSent: true, pending: true, email: "a@b.com" }),
    registrationOutcome({ emailSent: false, pending: true, email: "a@b.com" }),
    verificationOutcome("a@b.com"),
    resendOutcome("a@b.com"),
  ];
  for (const outcome of outcomes) {
    assert.notEqual(outcome.tone, TONE.error);
  }
});
