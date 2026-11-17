import test from "node:test";
import assert from "node:assert/strict";

import {
  sanitizeTin,
  normalizeTin,
  formatTinInput,
  formatTinDisplay,
  matchesTin,
  TIN_MAX_DIGITS,
} from "../src/utils/tin.js";
import { validateField, buildPayload } from "../src/utils/validation.js";
import {
  validateContractField,
  buildContractPayload,
} from "../src/utils/contractValidation.js";

// TIN: digits only, exactly 12 digits (the single source of truth is
// src/utils/tin.js).
// Civil status: optional everywhere (the personnel column is nullable).

test("sanitizeTin keeps digits only and caps the length", () => {
  assert.equal(sanitizeTin("123-456-789"), "123456789");
  assert.equal(sanitizeTin("12a3b4c5"), "12345");
  assert.equal(sanitizeTin("1234567890123456789"), "123456789012");
  assert.equal(sanitizeTin(""), "");
  assert.equal(sanitizeTin(null), "");
});

test("normalizeTin is the canonical stored form (digits only)", () => {
  assert.equal(normalizeTin("129-687-942-000"), "129687942000");
  assert.equal(normalizeTin("129687942000"), "129687942000");
  assert.equal(normalizeTin(""), "");
  assert.equal(normalizeTin(null), "");
});

test("formatTinInput groups the digits in threes", () => {
  assert.equal(formatTinInput("999888777000"), "999-888-777-000");
  assert.equal(formatTinInput("12345"), "123-45");
  assert.equal(formatTinInput("123456789012"), "123-456-789-012");
});

test("formatTinInput never exceeds the digit cap", () => {
  const formatted = formatTinInput("1234567890123456789");
  assert.equal(formatted.replace(/\D/g, "").length, TIN_MAX_DIGITS);
});

test("formatTinDisplay groups a stored value in threes", () => {
  // A TIN entered without hyphens is shown in the standard format.
  assert.equal(formatTinDisplay("129687942000"), "129-687-942-000");
  // A TIN that already has hyphens is shown the same way - no double dashes.
  assert.equal(formatTinDisplay("129-687-942-000"), "129-687-942-000");
  assert.equal(formatTinDisplay("123-456-789-101-1"), "123-456-789-101-1");
});

test("formatTinDisplay never invents or drops digits", () => {
  // Stored records keep whatever digits they hold (legacy values may be
  // shorter or longer); display regroups them without rewriting.
  for (const digits of ["123456789012", "1234567890123", "12345678901234", "123456789012345"]) {
    const shown = formatTinDisplay(digits);
    assert.equal(shown.replace(/\D/g, ""), digits);
    assert.ok(!shown.includes("--"), "no doubled separators");
    assert.ok(!shown.startsWith("-") && !shown.endsWith("-"), "no dangling separators");
  }
});

test("formatTinDisplay handles empty and partial values", () => {
  assert.equal(formatTinDisplay(""), "");
  assert.equal(formatTinDisplay(null), "");
  assert.equal(formatTinDisplay("1"), "1");
  assert.equal(formatTinDisplay("12"), "12");
  assert.equal(formatTinDisplay("1234"), "123-4");
});

test("matchesTin finds a TIN by its digits", () => {
  assert.equal(matchesTin("129687942000", "129687"), true);
  assert.equal(matchesTin("129-687-942-000", "129-687"), true);
  assert.equal(matchesTin("129687942000", "942"), true);
  assert.equal(matchesTin("129687942000", "0000"), false);
  // A search term without digits never matches a TIN.
  assert.equal(matchesTin("129687942000", "juan"), false);
  assert.equal(matchesTin("129687942000", ""), false);
});

// ── Employee form (utils/validation.js) ──────────────────────────────────────

test("civil status is optional on the employee form", () => {
  assert.equal(validateField("civilStatus", ""), "");
  assert.equal(validateField("civilStatus", undefined), "");
  assert.equal(validateField("civilStatus", "Single"), "");
});

test("an unknown civil status is still rejected", () => {
  assert.match(validateField("civilStatus", "Complicated"), /valid civil status/i);
});

test("TIN requires exactly 12 digits", () => {
  assert.match(validateField("tin", "1"), /exactly 12 digits/);
  assert.match(validateField("tin", "123456789"), /exactly 12 digits/);
  assert.match(validateField("tin", "123456789012345"), /exactly 12 digits/);
  assert.match(validateField("tin", "123-456-789-012-345"), /exactly 12 digits/);
  assert.equal(validateField("tin", "123456789012"), "");
  assert.equal(validateField("tin", "123-456-789-012"), "");
});

test("TIN rejects more than 12 digits", () => {
  assert.match(validateField("tin", "1234567890123"), /exactly 12 digits/);
});

test("TIN rejects non-digit input", () => {
  assert.match(validateField("tin", "abc"), /digits only/);
});

test("the employee payload posts TIN digits only", () => {
  assert.equal(buildPayload({ tin: "999-888-777-000" }).tin, "999888777000");
});

// ── Contract form (utils/contractValidation.js) ──────────────────────────────

test("civil status is optional on the contract form", () => {
  assert.equal(validateContractField("civil_status", ""), "");
  assert.equal(validateContractField("civil_status", undefined), "");
  assert.equal(validateContractField("civil_status", "Married"), "");
});

test("contract TIN requires exactly 12 digits", () => {
  assert.match(validateContractField("tin_id", "12345"), /exactly 12 digits/);
  assert.match(validateContractField("tin_id", "123456789012345"), /exactly 12 digits/);
  assert.match(
    validateContractField("tin_id", "1234567890123"),
    /exactly 12 digits/,
  );
  assert.equal(validateContractField("tin_id", "123456789012"), "");
  assert.match(validateContractField("tin_id", "abc"), /digits only/);
});

test("the contract payload posts TIN digits only", () => {
  assert.equal(
    buildContractPayload({ tin_id: "999-888-777-000" }).tin_id,
    "999888777000",
  );
});
