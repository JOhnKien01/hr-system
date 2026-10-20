import test from "node:test";
import assert from "node:assert/strict";

import { maskEmail } from "../src/utils/maskEmail.js";

// The destination address is shown once, partially masked.

test("the local part is shortened and the domain is kept", () => {
  assert.equal(maskEmail("jerome.smith@gmail.com"), "jer***@gmail.com");
});

test("a short local part is masked completely", () => {
  assert.equal(maskEmail("ab@gmail.com"), "ab***@gmail.com");
});

test("the domain is never masked", () => {
  assert.equal(maskEmail("someone@company.co.uk"), "som***@company.co.uk");
});

test("an empty or malformed value is returned as-is", () => {
  assert.equal(maskEmail(""), "");
  assert.equal(maskEmail("@gmail.com"), "@gmail.com");
  assert.equal(maskEmail("not-an-email"), "not-an-email");
});
