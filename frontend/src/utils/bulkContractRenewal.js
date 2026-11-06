// Bulk contract renewal rules for the Contract of Service / Job Order page.
//
// No new renewal engine lives here: a bulk renewal is the existing single
// renewal (POST /employees/contract/:id/decision) applied once per selected
// record. These helpers only plan each employee's own next term, validate the
// reviewed dates with the same rules as the Manage Contract form, and turn a
// row into the payload that endpoint already accepts.
//
// Everything is pure so the review table can be tested without a browser
// (frontend/tests/bulkContractRenewal.test.mjs).

import {
  CONTRACT_DECISION,
  addDaysIso,
  buildDecisionPayload,
  dateOnly,
  defaultRenewalDates,
  isValidIsoDate,
  validateRenewal,
} from "./contractDecision.js";
import { getContractExpiration } from "./contractExpiration.js";

// Review-table state for one selected contract.
export const BULK_RENEWAL_STATUS = {
  ELIGIBLE: "eligible",
  VALIDATION: "validation",
  INELIGIBLE: "ineligible",
};

// Per-record processing outcome.
export const BULK_RENEWAL_RESULT = {
  SUCCESS: "success",
  FAILED: "failed",
  SKIPPED: "skipped",
};

export const DEFAULT_RENEWAL_MONTHS = 12;
export const MIN_RENEWAL_MONTHS = 1;
export const MAX_RENEWAL_MONTHS = 60;

function pad(value) {
  return String(value).padStart(2, "0");
}

export function clampRenewalMonths(months) {
  const value = Number(months);
  if (!Number.isFinite(value)) return DEFAULT_RENEWAL_MONTHS;
  return Math.min(MAX_RENEWAL_MONTHS, Math.max(MIN_RENEWAL_MONTHS, Math.trunc(value)));
}

// Calendar-month arithmetic on UTC day boundaries, clamping the day to the
// target month (31 Jan + 1 month = 28/29 Feb). Returns "" for an invalid date.
export function addMonthsIso(value, months) {
  const text = dateOnly(value);
  if (!isValidIsoDate(text)) return "";

  const count = Math.trunc(Number(months));
  if (!Number.isFinite(count) || count < 1) return "";

  const [year, month, day] = text.split("-").map(Number);
  const monthIndex = month - 1 + count;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();

  return `${targetYear}-${pad(targetMonth + 1)}-${pad(Math.min(day, lastDay))}`;
}

// Each contract gets its OWN next term: the day after its current end date,
// ending the day before the anniversary of that start date. This is the same
// convention as defaultRenewalDates(), which remains the source of the start
// date (including its fallback for an open-ended contract).
export function suggestRenewalPeriod(contract = {}, months = DEFAULT_RENEWAL_MONTHS) {
  const contractStart = defaultRenewalDates({
    contractStart: contract.engagement_date,
    contractEnd: contract.separation_date,
  }).contractStart;

  const contractEnd = addDaysIso(addMonthsIso(contractStart, clampRenewalMonths(months)), -1);

  return { contractStart, contractEnd };
}

export function employeeNameOf(contract = {}) {
  const fullName = String(contract.full_name ?? "").trim();
  if (fullName) return fullName;

  const structured = [contract.first_name, contract.middle_name, contract.last_name]
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
    .join(" ");

  return structured || (contract.employee_id ? `Employee #${contract.employee_id}` : "Employee");
}

// One review row per selected contract. `contract` is kept whole so the payload
// can carry the employee's existing employment type unchanged.
export function buildBulkRenewalRows(contracts = [], months = DEFAULT_RENEWAL_MONTHS) {
  return contracts.map((contract, index) => ({
    key: String(contract.employee_id ?? index),
    employee_id: contract.employee_id,
    contract,
    employment_status_name: String(contract.employment_status_name ?? "").trim(),
    currentStart: dateOnly(contract.engagement_date),
    currentEnd: dateOnly(contract.separation_date),
    ...suggestRenewalPeriod(contract, months),
    manual: false,
  }));
}

// A row the administrator can fix (dates) is VALIDATION, while a record that
// cannot be renewed at all is INELIGIBLE. Only ELIGIBLE rows are submitted.
export function validateBulkRenewalRow(row = {}, { today } = {}) {
  const reasons = [];

  if (!row.contract) reasons.push("The contract record is unavailable.");
  if (!row.employee_id) reasons.push("The employee record is missing.");

  const employmentType = String(row.employment_status_name ?? "").trim();
  if (!employmentType) reasons.push("The employment type is missing.");

  if (!isValidIsoDate(row.currentEnd)) {
    reasons.push("The current contract end date is missing or invalid.");
  } else if (String(row.contract?.separation_cause ?? "").trim()) {
    reasons.push(
      `The current contract period is already closed (${String(row.contract.separation_cause).trim()}).`,
    );
  } else if (today && getContractExpiration(row.currentEnd, today).status === "expired") {
    reasons.push("The contract has already expired and is awaiting separation.");
  }

  if (reasons.length) {
    return { status: BULK_RENEWAL_STATUS.INELIGIBLE, reasons, fields: {} };
  }

  const validation = validateRenewal({
    contractStart: row.contractStart,
    contractEnd: row.contractEnd,
    currentStart: row.currentStart,
    currentEnd: row.currentEnd,
  });

  if (!validation.isValid) {
    return {
      status: BULK_RENEWAL_STATUS.VALIDATION,
      reasons: Object.values(validation.fields),
      fields: validation.fields,
    };
  }

  return { status: BULK_RENEWAL_STATUS.ELIGIBLE, reasons: [], fields: {} };
}

// Counts for the review header and the confirmation summary.
export function summarizeBulkRenewal(rows = [], { today } = {}) {
  const summary = {
    total: rows.length,
    eligible: 0,
    validation: 0,
    ineligible: 0,
    jobOrder: 0,
    contractOfService: 0,
    eligibleJobOrder: 0,
    eligibleContractOfService: 0,
  };

  for (const row of rows) {
    const validation = validateBulkRenewalRow(row, { today });

    if (validation.status === BULK_RENEWAL_STATUS.ELIGIBLE) summary.eligible += 1;
    else if (validation.status === BULK_RENEWAL_STATUS.VALIDATION) summary.validation += 1;
    else summary.ineligible += 1;

    const isJobOrder = row.employment_status_name === "Job Order";
    const isContractOfService = row.employment_status_name === "Contract of Service";

    if (isJobOrder) summary.jobOrder += 1;
    if (isContractOfService) summary.contractOfService += 1;

    if (validation.status === BULK_RENEWAL_STATUS.ELIGIBLE) {
      if (isJobOrder) summary.eligibleJobOrder += 1;
      if (isContractOfService) summary.eligibleContractOfService += 1;
    }
  }

  return summary;
}

// The exact body the existing decision endpoint accepts for a renewal. The
// employee's current type is sent back unchanged, so Job Order and Contract of
// Service records keep their own type in the new period.
export function buildBulkRenewalPayload(row = {}) {
  return buildDecisionPayload(
    CONTRACT_DECISION.RENEW,
    {
      contractStart: row.contractStart,
      contractEnd: row.contractEnd,
      employmentStatusName: row.employment_status_name,
    },
    {
      full_name: row.contract?.full_name,
      first_name: row.contract?.first_name,
      last_name: row.contract?.last_name,
      employment_status_name: row.employment_status_name,
    },
  );
}

// Used before a retry: a record whose current end date moved has already been
// renewed, so it must never be submitted a second time.
export function isRenewalAlreadyCreated(previousEnd, currentEnd) {
  const before = dateOnly(previousEnd);
  const after = dateOnly(currentEnd);
  return Boolean(before && after && before !== after);
}

export function bulkRenewalResultSummary(rows = []) {
  const summary = {
    total: rows.length,
    success: 0,
    failed: 0,
    skipped: 0,
    pending: 0,
  };

  for (const row of rows) {
    const status = row.result?.status;
    if (status === BULK_RENEWAL_RESULT.SUCCESS) summary.success += 1;
    else if (status === BULK_RENEWAL_RESULT.FAILED) summary.failed += 1;
    else if (status === BULK_RENEWAL_RESULT.SKIPPED) summary.skipped += 1;
    else summary.pending += 1;
  }

  return summary;
}
