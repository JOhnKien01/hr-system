// PH mobile number helpers — the single source of truth for turning anything
// the user types (or a legacy stored value) into "+639XXXXXXXXX".
import test from "node:test";
import assert from "node:assert/strict";

import {
  mobileDigits,
  normalizeMobileNumber,
  formatMobileSubscriber,
  formatMobileDisplay,
} from "../src/utils/validation.js";

test("mobileDigits strips the country code and the local 0 prefix", () => {
  assert.equal(mobileDigits("+639171234567"), "9171234567");
  assert.equal(mobileDigits("639171234567"), "9171234567");
  assert.equal(mobileDigits("09171234567"), "9171234567");
  assert.equal(mobileDigits("9171234567"), "9171234567");
});

test("mobileDigits never loses a number while it is being typed", () => {
  assert.equal(mobileDigits("6"), "6");
  assert.equal(mobileDigits("63"), "63");
  assert.equal(mobileDigits("0"), "0");
});

test("mobileDigits caps the subscriber number at ten digits", () => {
  assert.equal(mobileDigits("91712345678999"), "9171234567");
});

test("normalizeMobileNumber writes the canonical +639XXXXXXXXX form", () => {
  assert.equal(normalizeMobileNumber("09171234567"), "+639171234567");
  assert.equal(normalizeMobileNumber("917 123 4567"), "+639171234567");
  assert.equal(normalizeMobileNumber("+639171234567"), "+639171234567");
  assert.equal(normalizeMobileNumber(""), "");
});

test("normalizeMobileNumber keeps an invalid value as typed so it can be flagged", () => {
  assert.equal(normalizeMobileNumber("12345"), "12345");
});

test("the display helpers group the digits for reading", () => {
  assert.equal(formatMobileSubscriber("9171234567"), "917 123 4567");
  assert.equal(formatMobileDisplay("9171234567"), "+63 917 123 4567");
  assert.equal(formatMobileDisplay(""), "");
});
