import test from "node:test";
import assert from "node:assert/strict";

import {
  BULK_RENEWAL_RESULT,
  BULK_RENEWAL_STATUS,
  addMonthsIso,
  buildBulkRenewalPayload,
  buildBulkRenewalRows,
  bulkRenewalResultSummary,
  isRenewalAlreadyCreated,
  suggestRenewalPeriod,
  summarizeBulkRenewal,
  validateBulkRenewalRow,
} from "../src/utils/bulkContractRenewal.js";

const TODAY = "2026-11-05";

const CONTRACTS = [
  {
    employee_id: 1,
    full_name: "Ada Combes",
    first_name: "Ada",
    last_name: "Combes",
    employment_status_name: "Job Order",
    engagement_date: "2025-12-01",
    separation_date: "2026-12-31",
    separation_cause: null,
  },
  {
    employee_id: 2,
    full_name: "Ben Reyes",
    first_name: "Ben",
    last_name: "Reyes",
    employment_status_name: "Contract of Service",
    engagement_date: "2026-01-15",
    separation_date: "2027-03-14",
    separation_cause: null,
  },
  {
    employee_id: 3,
    full_name: "Cara Lim",
    employment_status_name: "Job Order",
    engagement_date: "2026-02-01",
    separation_date: null,
    separation_cause: null,
  },
  {
    employee_id: 4,
    full_name: "Dino Tan",
    employment_status_name: "Contract of Service",
    engagement_date: "2025-10-01",
    separation_date: "2026-10-01",
    separation_cause: null,
  },
  {
    employee_id: 5,
    full_name: "Eve Cruz",
    employment_status_name: "Job Order",
    engagement_date: "2025-01-01",
    separation_date: "2027-01-01",
    separation_cause: "Did Not Renew",
  },
];

test("month arithmetic clamps to the last day of the target month", () => {
  assert.equal(addMonthsIso("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsIso("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonthsIso("2026-12-15", 12), "2027-12-15");
  assert.equal(addMonthsIso("2026-08-31", 6), "2027-02-28");
  assert.equal(addMonthsIso("not-a-date", 12), "");
  assert.equal(addMonthsIso("2026-01-01", 0), "");
});

test("each contract keeps its own proposed renewal dates", () => {
  const first = suggestRenewalPeriod(CONTRACTS[0], 12);
  assert.equal(first.contractStart, "2027-01-01");
  assert.equal(first.contractEnd, "2027-12-31");

  const second = suggestRenewalPeriod(CONTRACTS[1], 12);
  assert.equal(second.contractStart, "2027-03-15");
  assert.equal(second.contractEnd, "2028-03-14");

  // Different contract lengths still start from each employee's own end date.
  const sixMonths = suggestRenewalPeriod(CONTRACTS[1], 6);
  assert.equal(sixMonths.contractStart, "2027-03-15");
  assert.equal(sixMonths.contractEnd, "2027-09-14");
});

test("the review marks missing, closed and expired contracts ineligible", () => {
  const rows = buildBulkRenewalRows(CONTRACTS, 12);

  assert.equal(
    validateBulkRenewalRow(rows[0], { today: TODAY }).status,
    BULK_RENEWAL_STATUS.ELIGIBLE,
  );
  assert.equal(
    validateBulkRenewalRow(rows[1], { today: TODAY }).status,
    BULK_RENEWAL_STATUS.ELIGIBLE,
  );

  const noEnd = validateBulkRenewalRow(rows[2], { today: TODAY });
  assert.equal(noEnd.status, BULK_RENEWAL_STATUS.INELIGIBLE);
  assert.match(noEnd.reasons.join(" "), /end date is missing/i);

  const expired = validateBulkRenewalRow(rows[3], { today: TODAY });
  assert.equal(expired.status, BULK_RENEWAL_STATUS.INELIGIBLE);
  assert.match(expired.reasons.join(" "), /already expired/i);

  const closed = validateBulkRenewalRow(rows[4], { today: TODAY });
  assert.equal(closed.status, BULK_RENEWAL_STATUS.INELIGIBLE);
  assert.match(closed.reasons.join(" "), /already closed/i);
});

test("an overlapping or invalid proposed period needs correction", () => {
  const [row] = buildBulkRenewalRows(CONTRACTS, 12);

  const overlapping = validateBulkRenewalRow(
    { ...row, contractStart: "2026-12-15" },
    { today: TODAY },
  );
  assert.equal(overlapping.status, BULK_RENEWAL_STATUS.VALIDATION);
  assert.match(overlapping.reasons.join(" "), /after the current contract end date/i);

  const backwards = validateBulkRenewalRow(
    { ...row, contractStart: "2027-01-01", contractEnd: "2026-12-01" },
    { today: TODAY },
  );
  assert.equal(backwards.status, BULK_RENEWAL_STATUS.VALIDATION);
  assert.match(backwards.reasons.join(" "), /earlier than the start date/i);

  const duplicate = validateBulkRenewalRow(
    { ...row, contractStart: "2026-12-15", contractEnd: "2026-12-31" },
    { today: TODAY },
  );
  assert.equal(duplicate.status, BULK_RENEWAL_STATUS.VALIDATION);
  assert.match(duplicate.reasons.join(" "), /later than the current contract end date/i);
});

test("the summary separates eligible, fixable and ineligible records by type", () => {
  const rows = buildBulkRenewalRows(CONTRACTS, 12);
  const summary = summarizeBulkRenewal(rows, { today: TODAY });

  assert.equal(summary.total, 5);
  assert.equal(summary.eligible, 2);
  assert.equal(summary.validation, 0);
  assert.equal(summary.ineligible, 3);
  assert.equal(summary.jobOrder, 3);
  assert.equal(summary.contractOfService, 2);
  assert.equal(summary.eligibleJobOrder, 1);
  assert.equal(summary.eligibleContractOfService, 1);
});

test("the payload preserves each employee's own employment type", () => {
  const rows = buildBulkRenewalRows(CONTRACTS, 12);

  assert.deepEqual(buildBulkRenewalPayload(rows[0]), {
    action: "renew",
    engagement_date: "2027-01-01",
    separation_date: "2027-12-31",
    employment_status_name: "Job Order",
  });

  assert.equal(
    buildBulkRenewalPayload(rows[1]).employment_status_name,
    "Contract of Service",
  );
});

test("a moved end date means the renewal already happened", () => {
  assert.equal(isRenewalAlreadyCreated("2026-12-31", "2027-12-31"), true);
  assert.equal(
    isRenewalAlreadyCreated("2026-12-31T00:00:00.000Z", "2026-12-31"),
    false,
  );
  assert.equal(isRenewalAlreadyCreated("", "2027-12-31"), false);
  assert.equal(isRenewalAlreadyCreated(null, null), false);
});

test("the results summary counts successes, failures and skipped rows", () => {
  const summary = bulkRenewalResultSummary([
    { result: { status: BULK_RENEWAL_RESULT.SUCCESS } },
    { result: { status: BULK_RENEWAL_RESULT.SUCCESS } },
    { result: { status: BULK_RENEWAL_RESULT.FAILED } },
    { result: { status: BULK_RENEWAL_RESULT.SKIPPED } },
    {},
  ]);

  assert.deepEqual(summary, {
    total: 5,
    success: 2,
    failed: 1,
    skipped: 1,
    pending: 1,
  });
});
