import test from "node:test";
import assert from "node:assert/strict";

import { validateRecoveryEmail } from "../src/utils/recoveryEmail.js";

// The reset screen receives the address typed on the sign-in page - so the
// sign-in page has to refuse an empty or malformed one first.

test("a valid address is accepted and normalised", () => {
  const result = validateRecoveryEmail("  Juan.DelaCruz@Gmail.com ");
  assert.equal(result.ok, true);
  assert.equal(result.email, "juan.delacruz@gmail.com");
});

test("an empty address is refused with a clear instruction", () => {
  const result = validateRecoveryEmail("");
  assert.equal(result.ok, false);
  assert.match(result.message, /enter your email address/i);
});

test("a blank address is refused", () => {
  assert.equal(validateRecoveryEmail("   ").ok, false);
});

test("a malformed address is refused with a clear instruction", () => {
  const result = validateRecoveryEmail("not-an-email");
  assert.equal(result.ok, false);
  assert.match(result.message, /doesn't look right/i);
});

test("an address without a domain is refused", () => {
  assert.equal(validateRecoveryEmail("user@").ok, false);
  assert.equal(validateRecoveryEmail("user@example").ok, false);
});
