// Contract renewal / non-renewal rules for the profile's Manage Contract
// modal.
//
// The modal offers the two decisions the HRIS records on contract periods
// (one contract_service_record row each): renew (close the current period,
// insert the renewed term as a NEW period, and the contract type when it
// changes) or do not renew (separation_cause + effective date on the current
// period, no new record). The separation reasons are the values the system
// already records — the contract seed uses them, and the automatic expiry
// handler writes "Did Not Renew" — so no new vocabulary is introduced.
//
// Everything here is pure so the rules can be tested without a browser
// (frontend/tests/contractDecision.test.mjs).

import { philippineToday } from "./contractExpiration.js";

export const CONTRACT_DECISION = {
  RENEW: "renew",
  DO_NOT_RENEW: "do_not_renew",
};

// The modal's single "Contract Action" field. The values are the decisions the
// endpoint already accepts, so the dropdown is just a selector over them.
export const CONTRACT_ACTION_OPTIONS = [
  { value: CONTRACT_DECISION.RENEW, label: "Renew Contract" },
  { value: CONTRACT_DECISION.DO_NOT_RENEW, label: "Do Not Renew" },
];

export const SEPARATION_REASON_OPTIONS = [
  "Did Not Renew",
  "End of Contract",
  "Non-renewal",
  "Resignation",
];

// Pre-selected in the Do Not Renew form: a contract that simply ran out is the
// expected case, and it is the same reason the automatic expiry handler writes.
export const DEFAULT_SEPARATION_REASON = "Did Not Renew";

export const CONTRACT_TYPE_OPTIONS = ["Job Order", "Contract of Service"];

export const SEPARATION_REASON_MAX = 255;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86400000;

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

// True for real calendar dates like 2027-02-28; false for 2027-02-30 etc.
export function isValidIsoDate(value) {
  const text = String(value ?? "").trim();
  if (!ISO_DATE_RE.test(text)) return false;

  const [year, month, day] = text.split("-").map(Number);

  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month - 1)
  );
}

// The date part of a stored value ("2026-10-31" or "2026-10-31T00:00:00.000Z").
export function dateOnly(value) {
  return String(value ?? "").slice(0, 10);
}

// Calendar-date arithmetic on UTC day boundaries, so no local timezone offset
// can move the day.
export function addDaysIso(value, days) {
  const text = dateOnly(value);
  if (!isValidIsoDate(text)) return "";

  const [year, month, day] = text.split("-").map(Number);
  const stamp = Date.UTC(year, month - 1, day) + days * MS_PER_DAY;

  return new Date(stamp).toISOString().slice(0, 10);
}

// Sensible defaults for the renewal form: the day after the current end date
// (or after the current start date for an open-ended contract), for one
// contract year.
export function defaultRenewalDates({ contractStart, contractEnd } = {}, today) {
  const currentEnd = dateOnly(contractEnd);
  const currentStart = dateOnly(contractStart);
  const fallback = dateOnly(today) || new Date().toISOString().slice(0, 10);

  const base = isValidIsoDate(currentEnd)
    ? currentEnd
    : isValidIsoDate(currentStart)
      ? currentStart
      : fallback;

  const contractStartNext = addDaysIso(base, 1);

  return {
    contractStart: contractStartNext,
    contractEnd: addDaysIso(contractStartNext, 364),
  };
}

// Renewal rules. A renewal must be a real, forward-moving contract year — it
// can never repeat the stored dates, which is what makes a duplicate renewal
// impossible to submit from this form.
export function validateRenewal(values = {}) {
  const contractStart = dateOnly(values.contractStart);
  const contractEnd = dateOnly(values.contractEnd);
  const currentStart = dateOnly(values.currentStart);
  const currentEnd = dateOnly(values.currentEnd);

  const fields = {};

  if (!isValidIsoDate(contractStart)) {
    fields.contractStart = "Enter a valid contract start date.";
  }
  if (!isValidIsoDate(contractEnd)) {
    fields.contractEnd = "Enter a valid contract end date.";
  }

  if (!fields.contractStart && !fields.contractEnd && contractEnd < contractStart) {
    fields.contractEnd = "Contract end date cannot be earlier than the start date.";
  }

  if (
    !fields.contractStart &&
    isValidIsoDate(currentStart) &&
    contractStart < currentStart
  ) {
    fields.contractStart =
      "The new start date cannot be earlier than the current contract start date.";
  }

  // The renewed term is a NEW contract period: it must begin after the current
  // one ends, otherwise the two periods would overlap.
  if (
    !fields.contractStart &&
    isValidIsoDate(currentEnd) &&
    contractStart <= currentEnd
  ) {
    fields.contractStart =
      "The new start date must be after the current contract end date.";
  }

  if (!fields.contractEnd && isValidIsoDate(currentEnd) && contractEnd <= currentEnd) {
    fields.contractEnd =
      "The new end date must be later than the current contract end date.";
  }

  return { fields, isValid: Object.keys(fields).length === 0 };
}

// Non-renewal rules: only the reason is chosen — the effective separation date
// is the current Philippine date, filled in by the server when the decision is
// saved, so there is no date for the user to get wrong.
export function validateDoNotRenew(values = {}) {
  const reason = String(values.reason ?? "").trim();

  const fields = {};

  if (!reason) {
    fields.reason = "Choose a reason for separation.";
  } else if (!SEPARATION_REASON_OPTIONS.includes(reason)) {
    fields.reason = "Please choose a valid reason for separation.";
  } else if (reason.length > SEPARATION_REASON_MAX) {
    fields.reason = `Reason for separation must be ${SEPARATION_REASON_MAX} characters or fewer.`;
  }

  return { fields, isValid: Object.keys(fields).length === 0 };
}

// The POST /employees/contract/:id/decision body.
export function buildDecisionPayload(decision, values = {}, employee = {}) {
  if (decision === CONTRACT_DECISION.RENEW) {
    return {
      action: CONTRACT_DECISION.RENEW,
      engagement_date: dateOnly(values.contractStart),
      separation_date: dateOnly(values.contractEnd),
      employment_status_name:
        values.employmentStatusName ||
        employee.employment_status_name ||
        undefined,
    };
  }

  // No separation_date is sent: the server stamps the current Philippine date
  // as the effective separation date, so the client clock can never set it.
  return {
    action: CONTRACT_DECISION.DO_NOT_RENEW,
    separation_cause: String(values.reason ?? "").trim(),
  };
}

// Confirmation text for the ConfirmDialog shown before anything is written.
export function decisionConfirm(decision, values = {}, employee = {}) {
  const name =
    employee.full_name ||
    [employee.first_name, employee.last_name].filter(Boolean).join(" ") ||
    "This employee";

  if (decision === CONTRACT_DECISION.RENEW) {
    const type = values.employmentStatusName || employee.employment_status_name || "Contract of Service";
    return {
      title: "Renew this contract?",
      message: `${name}'s contract will be renewed as ${type}, running from ${formatContractDate(values.contractStart)} to ${formatContractDate(values.contractEnd)}. The new dates replace the current contract and the renewal is recorded in Contract History.`,
      confirmLabel: "Renew Contract",
      danger: false,
    };
  }

  // The selected reason IS the action: "Did Not Renew", "End of Contract",
  // "Non-renewal" and "Resignation" all end the engagement, but each records
  // its own wording as the separation cause, so the confirmation button must
  // name the selected reason instead of one fixed label.
  const selectedReason = String(values.reason ?? "").trim();
  const reason = selectedReason || "not renewed";

  return {
    title: "Mark this contract as not renewed?",
    message: `${name}'s contract will be marked "${reason}", effective today, ${formatContractDate(philippineToday())}. The record is archived immediately — the same archive workflow as the Archive button — so it leaves the active contract list but stays, with its full history, in the Archive.`,
    confirmLabel: selectedReason || "Do Not Renew",
    danger: true,
  };
}

// "November 5, 2026" for a business date; used by the confirmation copy and
// the modal's effective-date note.
export function formatContractDate(value) {
  const text = dateOnly(value);
  if (!isValidIsoDate(text)) return "the selected date";

  // Rendered through the app's UTC-pinned business-date formatter so the day
  // never shifts.
  return new Date(`${text}T00:00:00.000Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}
