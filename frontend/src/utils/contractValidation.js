/**
 * Validation helpers for the Contract of Service / Job Order Add Form.
 *
 * Mirrors the design of utils/validation.js (used by the employee Addform):
 * validate one field at a time for live feedback, validate the whole form on
 * submit, map backend field errors onto the form's keys, and focus the first
 * invalid field in the DOM.
 *
 * Field keys match ContractServiceAddForm's formData exactly (snake_case):
 *   first_name, middle_name, last_name, sex, civil_status, citizenship,
 *   date_of_birth, tin_id, email, contact_number,
 *   employment_status_name, contract_start, contract_end
 */

import { TIN_PATTERN, TIN_MAX_DIGITS } from "./tin.js";
import { SUFFIX_MAX } from "./personnelName.js";

// ── DB-/backend-derived constants ─────────────────────────────────────────────

const FIELD_LABELS = {
  first_name: "First name",
  middle_name: "Middle name",
  maiden_first_name: "Maiden first name",
  maiden_middle_name: "Maiden middle name",
  maiden_last_name: "Maiden last name",
  last_name: "Last name",
  suffix_name: "Suffix",
  sex: "Sex",
  civil_status: "Civil status",
  citizenship: "Citizenship",
  date_of_birth: "Date of birth",
  birthplace: "Birthplace (Optional)",
  tin_id: "TIN",
  email: "Email address",
  contact_number: "Mobile number",
  employment_status_name: "Employment status",
  position: "Position Title",
  contract_start: "Contract start date",
  contract_end: "Contract end date",
  eligibility: "Eligibility",
};

const REQUIRED_FIELDS = new Set([
  "first_name",
  "last_name",
  "sex",
  // civil_status is optional — the personnel column is nullable.
  "date_of_birth",
  "tin_id",
  // Every contract has a Position Title: the COS/JO list and the contract
  // profile both read contract_information.position, so a blank one leaves
  // the record without the role it was hired for.
  "position",
  "employment_status_name",
  "contract_start",
  "contract_end",
  // eligibility is optional (same as Official employees)
]);

const SEX_OPTIONS = ["Male", "Female"];
const CIVIL_STATUS_OPTIONS = ["Single", "Married", "Widowed", "Separated", "Divorced"];
const CITIZENSHIP_OPTIONS = ["Filipino", "Dual Citizenship", "Foreign National"];
const EMPLOYMENT_STATUS_OPTIONS = ["Job Order", "Contract of Service"];

const NAME_PATTERN = /^[A-Za-z\u00C0-\u024F\u2019'.-]+(?: [A-Za-z\u00C0-\u024F\u2019'.-]+)*$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_PATTERN = /^\+639\d{9}$/;

const NAME_MAX = 255;
const EMAIL_MAX = 254;

// ── Helpers ───────────────────────────────────────────────────────────────────

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

// Accepts YYYY-MM-DD and checks it is a real calendar date.
function isValidDateString(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month - 1)
  );
}

// ── Single-field validation ───────────────────────────────────────────────────

/**
 * Validate one field. Returns "" when valid, else a human-readable message.
 * `formData` is the whole current form, needed for the cross-field rule that
 * contract_end cannot be earlier than contract_start.
 */
export function validateContractField(name, value, formData = {}) {
  const raw = value;
  const trimmed = typeof raw === "string" ? raw.trim() : raw ?? "";
  const label = FIELD_LABELS[name] || name;
  const required = REQUIRED_FIELDS.has(name);

  if (required && (trimmed === "" || trimmed === null || trimmed === undefined)) {
    return `${label} is required.`;
  }

  switch (name) {
    case "sex":
      return !trimmed || SEX_OPTIONS.includes(trimmed)
        ? ""
        : `Please choose a valid ${label.toLowerCase()}.`;

    case "civil_status":
      return !trimmed || CIVIL_STATUS_OPTIONS.includes(trimmed)
        ? ""
        : `Please choose a valid ${label.toLowerCase()}.`;

    case "citizenship":
      return !trimmed || CITIZENSHIP_OPTIONS.includes(trimmed)
        ? ""
        : `Please choose a valid ${label.toLowerCase()}.`;

    case "employment_status_name":
      return !trimmed || EMPLOYMENT_STATUS_OPTIONS.includes(trimmed)
        ? ""
        : `Please choose a valid ${label.toLowerCase()}.`;

    case "first_name":
    case "last_name": {
      if (trimmed.length < 2)
        return `${label} must be at least 2 characters.`;
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      if (!NAME_PATTERN.test(trimmed))
        return `${label} can only contain letters, spaces, hyphens, and apostrophes.`;
      return "";
    }

    case "middle_name": {
      if (!trimmed) return "";
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      if (!NAME_PATTERN.test(trimmed))
        return `${label} can only contain letters, spaces, hyphens, and apostrophes.`;
      return "";
    }

    case "maiden_first_name":
    case "maiden_middle_name":
    case "maiden_last_name": {
      if (!trimmed) return "";
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      if (!NAME_PATTERN.test(trimmed))
        return `${label} can only contain letters, spaces, hyphens, and apostrophes.`;
      return "";
    }

    case "suffix_name": {
      // Optional; stored in personnel.suffix_name VARCHAR(50).
      if (!trimmed) return "";
      if (trimmed.length > SUFFIX_MAX)
        return `${label} must be ${SUFFIX_MAX} characters or fewer.`;
      return "";
    }

    case "tin_id": {
      if (!trimmed) return "";
      // Dashes/spaces are display formatting; every other character must be
      // a digit (the backend applies the same rule).
      const digits = trimmed.replace(/[- ,]/g, "");
      // formatTinInput already caps the digits; this is the last line of
      // defense (typed without the formatter, or dev tools).
      if (!TIN_PATTERN.test(digits))
        return `Enter a valid TIN (exactly ${TIN_MAX_DIGITS} digits, digits only).`;
      return "";
    }

    case "email": {
      if (!trimmed) return "";
      if (trimmed.length > EMAIL_MAX)
        return `${label} must be ${EMAIL_MAX} characters or fewer.`;
      if (!EMAIL_PATTERN.test(trimmed))
        return "Enter a valid email address.";
      return "";
    }

    case "contact_number":
      return trimmed && !MOBILE_PATTERN.test(trimmed)
        ? "Enter a valid PH mobile number (e.g. +639171234567)."
        : "";

    case "date_of_birth": {
      if (!isValidDateString(trimmed))
        return "Enter a valid date of birth.";
      const [year, month, day] = trimmed.split("-").map(Number);
      const parsed = new Date(year, month - 1, day);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (parsed > today) return "Date of birth cannot be in the future.";
      if (year < 1900) return "Date of birth looks too far in the past.";
      return "";
    }

    case "birthplace": {
      // Optional — only sanity-check the value when one is provided.
      if (!trimmed) return "";
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      return "";
    }

    case "contract_start": {
      if (!isValidDateString(trimmed))
        return "Enter a valid contract start date.";
      return "";
    }

    case "contract_end": {
      if (!isValidDateString(trimmed))
        return "Enter a valid contract end date.";
      // Cross-field rule: the contract cannot end before it starts.
      const start = formData.contract_start;
      if (start && isValidDateString(start) && trimmed < start) {
        return "Contract end date cannot be earlier than the start date.";
      }
      return "";
    }

    case "position": {
      // Required (checked above) free text — only the length is left to check.
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      return "";
    }

    case "eligibility": {
      // Optional — only sanity-check the value when one is provided.
      if (!trimmed) return "";
      if (trimmed.length > 150)
        return `${label} must be 150 characters or fewer.`;
      if (!/[A-Za-z0-9]/.test(trimmed))
        return `${label} appears to be invalid.`;
      return "";
    }

    default:
      return "";
  }
}

// ── Full-form validation ──────────────────────────────────────────────────────

/** Stable order so error display matches the visual layout of the form. */
const VALIDATION_ORDER = [
  "first_name",
  "middle_name",
  "maiden_first_name",
  "maiden_middle_name",
  "maiden_last_name",
  "last_name",
  "suffix_name",
  "sex",
  "civil_status",
  "citizenship",
  "date_of_birth",
  "birthplace",
  "tin_id",
  "email",
  "contact_number",
  "position",
  "employment_status_name",
  "contract_start",
  "contract_end",
  "eligibility",
];

/**
 * Validate every field.
 * @returns {{ fields: Record<string,string>, isValid: boolean }}
 */
export function validateContractForm(formData) {
  const fields = {};
  for (const name of VALIDATION_ORDER) {
    const message = validateContractField(name, formData[name], formData);
    if (message) fields[name] = message;
  }
  return { fields, isValid: Object.keys(fields).length === 0 };
}

// ── Payload helper ────────────────────────────────────────────────────────────

/** Trim all string values (the TIN is reduced to digits — the backend stores
 *  and compares digits, and the official employee form posts it the same way). */
export function buildContractPayload(formData) {
  const payload = {};
  for (const [key, value] of Object.entries(formData)) {
    payload[key] = typeof value === "string" ? value.trim() : value;
  }
  if (payload.tin_id) payload.tin_id = payload.tin_id.replace(/\D/g, "");
  return payload;
}

// ── Backend error mapping ─────────────────────────────────────────────────────

// Backend validators target the canonical employee payload keys; map them
// onto this form's snake_case keys.
const SERVER_FIELD_ALIASES = {
  firstName: "first_name",
  first_name: "first_name",
  middleName: "middle_name",
  middle_name: "middle_name",
  maiden_first_name: "maiden_first_name",
  maiden_middle_name: "maiden_middle_name",
  maiden_last_name: "maiden_last_name",
  lastName: "last_name",
  last_name: "last_name",
  suffixName: "suffix_name",
  suffix_name: "suffix_name",
  sex: "sex",
  civilStatus: "civil_status",
  civil_status: "civil_status",
  citizenship: "citizenship",
  dateOfBirth: "date_of_birth",
  date_of_birth: "date_of_birth",
  birthplace: "birthplace",
  tin: "tin_id",
  tinNumber: "tin_id",
  tin_number: "tin_id",
  tin_id: "tin_id",
  residentialAddress: "residential_address",
  residential_address: "residential_address",
  emailAddress: "email",
  email_address: "email",
  email: "email",
  mobileNumber: "contact_number",
  mobile_number: "contact_number",
  contact_number: "contact_number",
  statusName: "employment_status_name",
  position: "position",
  engagementDate: "contract_start",
  dateHired: "contract_start",
  separationDate: "contract_end",
  eligibility: "eligibility",
};

/**
 * Convert a `{ key: "message" }` object from the backend to this form's keys.
 */
export function mapContractServerFieldErrors(serverFields) {
  const mapped = {};
  for (const [key, message] of Object.entries(serverFields || {})) {
    mapped[SERVER_FIELD_ALIASES[key] || key] = message;
  }
  return mapped;
}

// ── DOM helpers ───────────────────────────────────────────────────────────────

/**
 * Focus the first invalid field. SexRadio renders no named <input>, so it is
 * targeted by its track class (same approach as utils/validation.js).
 */
export function focusContractError(fieldNames) {
  const first = fieldNames && fieldNames[0];
  if (!first) return;
  const target =
    first === "sex"
      ? document.querySelector(".sex-toggle-track button")
      : document.querySelector(`[name="${first}"]`);
  if (target) {
    target.focus();
    if (target.scrollIntoView)
      target.scrollIntoView({ block: "center", behavior: "smooth" });
  }
}
