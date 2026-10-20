import test from "node:test";
import assert from "node:assert/strict";

import {
  formatMonthDay,
  issuedParts,
  createCOSValues,
} from "../src/utils/generateCOS.js";

test("formatMonthDay renders ISO dates as 'September 01, 2025'", () => {
  assert.equal(formatMonthDay("2025-09-01"), "September 01, 2025");
  assert.equal(formatMonthDay("2026-01-05"), "January 05, 2026");
  assert.equal(formatMonthDay("2026-12-31"), "December 31, 2026");
  // No timezone shift — the day never rolls over.
  assert.equal(formatMonthDay("2026-01-01"), "January 01, 2026");
  // Unparseable input prints nothing.
  assert.equal(formatMonthDay(""), "");
  assert.equal(formatMonthDay("not-a-date"), "");
});

test("issuedParts splits the day, ordinal suffix, month and year", () => {
  assert.deepEqual(issuedParts("2026-10-21"), {
    day: "21",
    suffix: "st",
    month: "October",
    year: "2026",
  });

  assert.deepEqual(issuedParts("2026-01-05"), {
    day: "5",
    suffix: "th",
    month: "January",
    year: "2026",
  });

  // 11th/12th/13th keep "th".
  assert.equal(issuedParts("2026-11-11").suffix, "th");
  assert.equal(issuedParts("2026-11-12").suffix, "th");
  assert.equal(issuedParts("2026-11-13").suffix, "th");
  assert.equal(issuedParts("2026-11-22").suffix, "nd");
});

test("createCOSValues carries every editable field into the PDF values", () => {
  const values = createCOSValues({
    namePrefix: "Mr.",
    fullName: "Juan Dela Cruz",
    position: "Administrative Aide V",
    contractType: "Job Order",
    engagementDate: "2025-09-01",
    separationDate: "",
    issuedDate: "2026-06-15",
    signatoryName: "Maria Santos",
    signatoryPosition: "OIC Chief",
  });

  assert.equal(values.namePrefix, "Mr.");
  assert.equal(values.fullName, "Juan Dela Cruz");
  assert.equal(values.position, "Administrative Aide V");
  assert.equal(values.contractType, "Job Order");
  assert.equal(values.engagementDate, "2025-09-01");
  assert.equal(values.separationDate, "");
  assert.equal(values.issuedDate, "2026-06-15");
  assert.equal(values.signatoryName, "Maria Santos");
  assert.equal(values.signatoryPosition, "OIC Chief");

  // Missing fields become blank strings, never undefined.
  const empty = createCOSValues();
  assert.equal(empty.fullName, "");
  assert.equal(empty.contractType, "");
});
