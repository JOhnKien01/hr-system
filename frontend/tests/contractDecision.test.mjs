import test from "node:test";
import assert from "node:assert/strict";

import {
  CONTRACT_ACTION_OPTIONS,
  CONTRACT_DECISION,
  SEPARATION_REASON_OPTIONS,
  addDaysIso,
  buildDecisionPayload,
  dateOnly,
  decisionConfirm,
  defaultRenewalDates,
  formatContractDate,
  isValidIsoDate,
  validateDoNotRenew,
  validateRenewal,
} from "../src/utils/contractDecision.js";
import { philippineToday } from "../src/utils/contractExpiration.js";

// The contract ends 31 October 2026 and was hired 1 January 2026.
const CURRENT_START = "2026-01-01";
const CURRENT_END = "2026-10-31";

test("calendar-date helpers reject impossible dates", () => {
  assert.equal(isValidIsoDate("2027-02-28"), true);
  assert.equal(isValidIsoDate("2028-02-29"), true);
  assert.equal(isValidIsoDate("2027-02-29"), false);
  assert.equal(isValidIsoDate("2027-13-01"), false);
  assert.equal(isValidIsoDate(""), false);

  assert.equal(dateOnly("2026-10-31T00:00:00.000Z"), "2026-10-31");
  assert.equal(addDaysIso("2026-10-31", 1), "2026-11-01");
  assert.equal(addDaysIso("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysIso("not-a-date", 1), "");
});

test("renewal defaults start the day after the current contract ends", () => {
  const defaults = defaultRenewalDates({
    contractStart: CURRENT_START,
    contractEnd: CURRENT_END,
  });

  assert.equal(defaults.contractStart, "2026-11-01");
  // One contract year, ending the day before the anniversary.
  assert.equal(defaults.contractEnd, "2027-10-31");

  // Open-ended contract: start after its hire date.
  const openEnded = defaultRenewalDates({ contractStart: CURRENT_START });
  assert.equal(openEnded.contractStart, "2026-01-02");
});

test("a renewal must be complete and forward-moving", () => {
  const missing = validateRenewal({ currentStart: CURRENT_START, currentEnd: CURRENT_END });
  assert.equal(missing.isValid, false);
  assert.ok(missing.fields.contractStart);
  assert.ok(missing.fields.contractEnd);

  const backwardsEnd = validateRenewal({
    contractStart: "2026-11-01",
    contractEnd: "2026-10-15",
    currentStart: CURRENT_START,
    currentEnd: CURRENT_END,
  });
  assert.equal(backwardsEnd.isValid, false);
  assert.match(backwardsEnd.fields.contractEnd, /earlier than the start date/);

  const backwardsStart = validateRenewal({
    contractStart: "2025-12-01",
    contractEnd: "2027-10-31",
    currentStart: CURRENT_START,
    currentEnd: CURRENT_END,
  });
  assert.equal(backwardsStart.isValid, false);
  assert.match(backwardsStart.fields.contractStart, /current contract start date/);

  // Starting inside the current term would overlap it.
  const overlapping = validateRenewal({
    contractStart: "2026-10-15",
    contractEnd: "2027-10-31",
    currentStart: CURRENT_START,
    currentEnd: CURRENT_END,
  });
  assert.equal(overlapping.isValid, false);
  assert.match(overlapping.fields.contractStart, /after the current contract end date/);
});

test("a renewal cannot repeat or shorten the current contract", () => {
  // Same dates — this is what a double submit would send.
  const duplicate = validateRenewal({
    contractStart: CURRENT_START,
    contractEnd: CURRENT_END,
    currentStart: CURRENT_START,
    currentEnd: CURRENT_END,
  });
  assert.equal(duplicate.isValid, false);
  assert.match(duplicate.fields.contractEnd, /later than the current contract end date/);

  // Ends on the current end date — still no extension.
  const sameEnd = validateRenewal({
    contractStart: "2026-11-01",
    contractEnd: CURRENT_END,
    currentStart: CURRENT_START,
    currentEnd: CURRENT_END,
  });
  assert.equal(sameEnd.isValid, false);
  assert.ok(sameEnd.fields.contractEnd);

  // A shorter term is allowed as long as it extends past the current end
  // date; the rule is "must extend", not "must last a year".
  const shorterTerm = validateRenewal({
    contractStart: "2026-11-01",
    contractEnd: "2027-06-30",
    currentStart: CURRENT_START,
    currentEnd: CURRENT_END,
  });
  assert.equal(shorterTerm.isValid, true);
});

test("a valid renewal extension passes", () => {
  const valid = validateRenewal({
    contractStart: "2026-11-01",
    contractEnd: "2027-10-31",
    currentStart: CURRENT_START,
    currentEnd: CURRENT_END,
  });

  assert.equal(valid.isValid, true);
  assert.deepEqual(valid.fields, {});

  // An open-ended contract may be given its first end date.
  const openEnded = validateRenewal({
    contractStart: "2026-01-01",
    contractEnd: "2026-12-31",
    currentStart: CURRENT_START,
    currentEnd: "",
  });
  assert.equal(openEnded.isValid, true);
});

test("do-not-renew requires a reason from the existing list", () => {
  const empty = validateDoNotRenew({});
  assert.equal(empty.isValid, false);
  assert.ok(empty.fields.reason);
  // There is no effective-date field any more — the server stamps the current
  // Philippine date when the decision is saved.
  assert.equal(empty.fields.effectiveDate, undefined);

  const unknownReason = validateDoNotRenew({ reason: "Something else" });
  assert.equal(unknownReason.isValid, false);
  assert.match(unknownReason.fields.reason, /valid reason/);
});

test("a valid non-renewal passes and uses the existing reason list", () => {
  for (const reason of SEPARATION_REASON_OPTIONS) {
    const result = validateDoNotRenew({ reason });

    assert.equal(result.isValid, true, `${reason} should be accepted`);
    assert.deepEqual(result.fields, {});
  }
});

test("Did Not Renew is the default reason and Transfer to Other Agency is gone", () => {
  assert.equal(SEPARATION_REASON_OPTIONS[0], "Did Not Renew");
  assert.equal(
    SEPARATION_REASON_OPTIONS.includes("Transfer to Other Agency"),
    false,
    "Transfer to Other Agency is no longer offered",
  );

  // The pre-selected option must already be a valid reason, so a non-renewal
  // can be confirmed without touching the dropdown.
  const preselected = validateDoNotRenew({
    reason: SEPARATION_REASON_OPTIONS[0],
  });

  assert.equal(preselected.isValid, true);
  assert.deepEqual(preselected.fields, {});
});

test("the Contract Action dropdown offers exactly the two decisions", () => {
  assert.deepEqual(
    CONTRACT_ACTION_OPTIONS.map((option) => option.value),
    [CONTRACT_DECISION.RENEW, CONTRACT_DECISION.DO_NOT_RENEW],
  );
  assert.deepEqual(
    CONTRACT_ACTION_OPTIONS.map((option) => option.label),
    ["Renew Contract", "Do Not Renew"],
  );
});

test("the payload matches the decision endpoint's contract", () => {
  assert.deepEqual(
    buildDecisionPayload(
      CONTRACT_DECISION.RENEW,
      {
        contractStart: "2026-11-01",
        contractEnd: "2027-10-31",
        employmentStatusName: "Job Order",
      },
      { employment_status_name: "Contract of Service" },
    ),
    {
      action: "renew",
      engagement_date: "2026-11-01",
      separation_date: "2027-10-31",
      employment_status_name: "Job Order",
    },
  );

  const stopPayload = buildDecisionPayload(CONTRACT_DECISION.DO_NOT_RENEW, {
    reason: "  Did Not Renew  ",
    // Even a stray date in the form values must not reach the server: the
    // effective date is the server's Philippine today.
    effectiveDate: "2026-10-31",
  });

  assert.deepEqual(stopPayload, {
    action: "do_not_renew",
    separation_cause: "Did Not Renew",
  });
  assert.equal("separation_date" in stopPayload, false);
});

test("the confirmation button names the selected separation reason", () => {
  for (const reason of SEPARATION_REASON_OPTIONS) {
    const confirm = decisionConfirm(
      CONTRACT_DECISION.DO_NOT_RENEW,
      { reason },
      { full_name: "Ana Cruz" },
    );

    assert.equal(confirm.confirmLabel, reason);
    // The reason reaches the copy AND the payload, not just the button.
    assert.ok(confirm.message.includes(reason));
    assert.equal(
      buildDecisionPayload(CONTRACT_DECISION.DO_NOT_RENEW, { reason }).separation_cause,
      reason,
    );
  }

  // A blank reason would have been blocked by validation; the label still
  // falls back to a readable action instead of an empty button.
  assert.equal(
    decisionConfirm(CONTRACT_DECISION.DO_NOT_RENEW, {}, {}).confirmLabel,
    "Do Not Renew",
  );
});

test("the confirmation explains the decision before anything is saved", () => {
  const renew = decisionConfirm(
    CONTRACT_DECISION.RENEW,
    {
      contractStart: "2026-11-01",
      contractEnd: "2027-10-31",
      employmentStatusName: "Contract of Service",
    },
    { full_name: "Ana Cruz", employment_status_name: "Contract of Service" },
  );

  assert.equal(renew.danger, false);
  assert.equal(renew.confirmLabel, "Renew Contract");
  assert.match(renew.message, /Ana Cruz/);
  assert.match(renew.message, /November 1, 2026/);
  assert.match(renew.message, /October 31, 2027/);

  const stop = decisionConfirm(
    CONTRACT_DECISION.DO_NOT_RENEW,
    { reason: "Did Not Renew" },
    { full_name: "Ana Cruz" },
  );

  assert.equal(stop.danger, true);
  assert.equal(stop.confirmLabel, "Did Not Renew");
  assert.match(stop.message, /Did Not Renew/);
  // The confirmation names the automatic date — today in the Philippines.
  assert.ok(stop.message.includes(formatContractDate(philippineToday())));
  assert.match(stop.message, /archived immediately/);
  assert.match(stop.message, /Archive/);
});
