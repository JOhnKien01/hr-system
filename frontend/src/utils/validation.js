/**
 * Reusable validation helpers for the HRIS application.
 *
 * Every rule in this file is derived from the actual MySQL schema
 * (information_schema), backend controllers, and the application's
 * established field requirements (mirroring ContractServiceAddForm patterns).
 *
 * Design
 * ------
 * • `validateField(name, value, context)` validates a single field.
 * • `validateForm(formData, context)` validates all fields and returns
 *   `{ fields, isValid }` where `fields` is a `{ fieldName: message }` map.
 * • `buildPayload(formData)` trims whitespace, normalises TIN, and
 *   attaches any constant payload keys.
 * • `mapServerFieldErrors(serverFields)` converts snake_case backend
 *   error keys to the camelCase keys used by the React form state.
 * • `focusFirstError(fieldNames)` scrolls to and focuses the first
 *   invalid field in the DOM.
 *
 * Context object (second arg to validateField / validateForm)
 * ------
 * `context.dropdowns` — the dropdown options object returned by
 * `getDropdownOptions()`, needed to validate FK-backed combo fields
 * (plantillaId, employmentStatusId).  Pass `null` when no dynamic
 * options are required.
 */

import { TIN_PATTERN, TIN_MAX_DIGITS } from "./tin.js";
import { SUFFIX_MAX } from "./personnelName.js";

// ── DB-derived constants ──────────────────────────────────────────────────────

const FIELD_LABELS = {
  lastName: "Last name",
  firstName: "First name",
  middleName: "Middle name",
  suffixName: "Suffix",
  maidenLastName: "Maiden last name",
  maidenFirstName: "Maiden first name",
  maidenMiddleName: "Maiden middle name",
  sex: "Sex",
  civilStatus: "Civil status",
  citizenship: "Citizenship",
  dateOfBirth: "Date of birth",
  birthplace: "Birthplace (Optional)",
  tin: "TIN",
  eligibility: "Eligibility",
  emailAddress: "Email address",
  mobileNumber: "Mobile number",
  residentialAddress: "Residential address",
  plantillaId: "Plantilla item",
  employmentStatusId: "Employment status",
  step: "Step",
};

const REQUIRED_FIELDS = new Set([
  "lastName",
  "firstName",
  "sex",
  // civilStatus is optional — the personnel column is nullable.
  "citizenship",
  "dateOfBirth",
  "tin",
  "plantillaId",
  "employmentStatusId",
]);

const CIVIL_STATUS_OPTIONS = ["Single", "Married", "Widowed", "Separated", "Divorced"];
const CITIZENSHIP_OPTIONS = ["Filipino", "Dual Citizenship", "Foreign National"];
const SEX_OPTIONS = ["Male", "Female"];

const NAME_PATTERN = /^[A-Za-z\u00C0-\u024F\u2019'.-]+(?: [A-Za-z\u00C0-\u024F\u2019'.-]+)*$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_PATTERN = /^\+639\d{9}$/;

const NAME_MAX = 255;
const EMAIL_MAX = 254;
const ADDRESS_MAX = 255;
const ELIGIBILITY_MAX = 150;
const STEP_MAX = 127;

// ── Helpers ───────────────────────────────────────────────────────────────────

function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

// ── Single-field validation ───────────────────────────────────────────────────

/**
 * Validate one field.  Returns an empty string when valid, or a
 * human-readable error message.
 *
 * @param {string} name   — field key (matches initialFormData keys)
 * @param {*}      value  — raw value from formData
 * @param {object} [ctx]  — optional context; `ctx.dropdowns` provides
 *                            dynamic option lists for FK-backed combos
 */
export function validateField(name, value, ctx) {
  const dropdowns = ctx?.dropdowns;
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

    case "civilStatus":
      return !trimmed || CIVIL_STATUS_OPTIONS.includes(trimmed)
        ? ""
        : `Please choose a valid ${label.toLowerCase()}.`;

    case "citizenship":
      return !trimmed || CITIZENSHIP_OPTIONS.includes(trimmed)
        ? ""
        : `Please choose a valid ${label.toLowerCase()}.`;

    case "plantillaId": {
      if (!trimmed) return "";
      const valid = (dropdowns?.vacantPlantillaItems || []).some(
        (item) => String(item.plantilla_id) === String(trimmed),
      );
      return valid ? "" : "Please choose a valid plantilla item.";
    }

    case "employmentStatusId": {
      if (!trimmed) return "";
      const valid = (dropdowns?.employmentStatuses || []).some(
        (status) => String(status.employment_status_id) === String(trimmed),
      );
      return valid ? "" : "Please choose a valid employment status.";
    }

    case "step": {
      if (!trimmed) return "";
      if (!/^\d+$/.test(trimmed)) return "Step must be a whole number.";
      const step = Number(trimmed);
      if (step < 1 || step > STEP_MAX)
        return `Step must be between 1 and ${STEP_MAX}.`;
      return "";
    }

    case "lastName":
    case "firstName": {
      if (trimmed.length < 2)
        return `${label} must be at least 2 characters.`;
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      if (!NAME_PATTERN.test(trimmed))
        return `${label} can only contain letters, spaces, hyphens, and apostrophes.`;
      return "";
    }

    case "middleName":
    case "maidenLastName":
    case "maidenFirstName":
    case "maidenMiddleName": {
      if (!trimmed) return "";
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      if (!NAME_PATTERN.test(trimmed))
        return `${label} can only contain letters, spaces, hyphens, and apostrophes.`;
      return "";
    }

    case "birthplace": {
      // Optional — only sanity-check the value when one is provided.
      if (!trimmed) return "";
      if (trimmed.length > NAME_MAX)
        return `${label} must be ${NAME_MAX} characters or fewer.`;
      return "";
    }

    case "suffixName": {
      // Optional; stored in personnel.suffix_name VARCHAR(50).
      if (!trimmed) return "";
      if (trimmed.length > SUFFIX_MAX)
        return `${label} must be ${SUFFIX_MAX} characters or fewer.`;
      return "";
    }

    case "tin": {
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

    case "emailAddress": {
      if (!trimmed) return "";
      if (trimmed.length > EMAIL_MAX)
        return `${label} must be ${EMAIL_MAX} characters or fewer.`;
      if (!EMAIL_PATTERN.test(trimmed))
        return "Enter a valid email address.";
      return "";
    }

    case "mobileNumber":
      return trimmed && !MOBILE_PATTERN.test(trimmed)
        ? "Enter a valid PH mobile number (e.g. +639171234567)."
        : "";

    case "residentialAddress": {
      // Optional — only sanity-check the value when one is provided.
      if (!trimmed) return "";
      if (trimmed.length > ADDRESS_MAX)
        return `${label} must be ${ADDRESS_MAX} characters or fewer.`;
      if (!/[A-Za-z0-9]/.test(trimmed))
        return `${label} appears to be invalid.`;
      return "";
    }

    case "eligibility": {
      // Optional — only sanity-check the value when one is provided.
      if (!trimmed) return "";
      if (trimmed.length > ELIGIBILITY_MAX)
        return `${label} must be ${ELIGIBILITY_MAX} characters or fewer.`;
      if (!/[A-Za-z0-9]/.test(trimmed))
        return `${label} appears to be invalid.`;
      return "";
    }

    case "dateOfBirth": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed))
        return "Enter a valid date of birth.";
      const [year, month, day] = trimmed.split("-").map(Number);
      if (
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > daysInMonth(year, month - 1)
      )
        return "Enter a valid date of birth.";
      const parsed = new Date(year, month - 1, day);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (parsed > today) return "Date of birth cannot be in the future.";
      if (year < 1900)
        return "Date of birth looks too far in the past.";
      return "";
    }

    default:
      return "";
  }
}

// ── Full-form validation ──────────────────────────────────────────────────────

/**
 * Field order kept intentionally stable so error display order
 * matches the visual layout of the form.
 */
const VALIDATION_ORDER = [
  "lastName",
  "firstName",
  "middleName",
  "suffixName",
  "maidenLastName",
  "maidenFirstName",
  "maidenMiddleName",
  "sex",
  "civilStatus",
  "citizenship",
  "dateOfBirth",
  "birthplace",
  "tin",
  "emailAddress",
  "mobileNumber",
  "residentialAddress",
  "eligibility",
  "plantillaId",
  "step",
  "employmentStatusId",
];

/**
 * Validate every field in formData.
 * @returns {{ fields: Record<string,string>, isValid: boolean }}
 */
export function validateForm(formData, ctx) {
  const fields = {};
  for (const name of VALIDATION_ORDER) {
    const message = validateField(name, formData[name], ctx);
    if (message) fields[name] = message;
  }
  return { fields, isValid: Object.keys(fields).length === 0 };
}

// ── Payload helpers ───────────────────────────────────────────────────────────

/**
 * Trim all string values, strip non-digits from TIN,
 * and attach the constant employment type key.
 */
export function buildPayload(formData, extraKeys = {}) {
  const payload = {};
  for (const [key, value] of Object.entries(formData)) {
    payload[key] = typeof value === "string" ? value.trim() : value;
  }
  if (payload.tin) payload.tin = payload.tin.replace(/\D/g, "");
  return { ...payload, ...extraKeys };
}

// ── Backend error mapping ─────────────────────────────────────────────────────

const FIELD_ALIASES = {
  last_name: "lastName",
  first_name: "firstName",
  middle_name: "middleName",
  suffix_name: "suffixName",
  maiden_last_name: "maidenLastName",
  maiden_first_name: "maidenFirstName",
  maiden_middle_name: "maidenMiddleName",
  date_of_birth: "dateOfBirth",
  birthplace: "birthplace",
  civil_status: "civilStatus",
  tin_number: "tin",
  tinNumber: "tin",
  email_address: "emailAddress",
  mobile_number: "mobileNumber",
  residential_address: "residentialAddress",
  plantilla_id: "plantillaId",
  employment_status_id: "employmentStatusId",
  employmentStatus: "employmentStatusId",
};

/**
 * Convert a `{ snake_case_key: "message" }` object from the backend
 * to the camelCase keys used by the React form state.
 */
export function mapServerFieldErrors(serverFields) {
  const mapped = {};
  for (const [key, message] of Object.entries(serverFields || {})) {
    mapped[FIELD_ALIASES[key] || key] = message;
  }
  return mapped;
}

// ── DOM helpers ───────────────────────────────────────────────────────────────

/**
 * Scroll to and focus the first field whose name appears in `fieldNames`.
 * Handles the special case of the SexRadio component which has no
 * named <input>.
 */
export function focusFirstError(fieldNames) {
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

// A PH mobile is "+63" + a 10-digit subscriber number that starts with 9.
// The helper below is the single source of truth for turning anything the
// user types (or a legacy stored value) into those subscriber digits.
export const MOBILE_SUBSCRIBER_DIGITS = 10;

export function mobileDigits(raw) {
  const text = String(raw || "").trim();

  // A value we stored ourselves ("+639171234567") keeps its digits as-is.
  if (text.startsWith("+63")) {
    return text.slice(3).replace(/\D/g, "").slice(0, MOBILE_SUBSCRIBER_DIGITS);
  }

  let digits = text.replace(/\D/g, "");
  // Strip a typed country code ("63917...") or local prefix ("0917...").
  // A bare "6" or "63" is left alone so the number does not vanish mid-typing.
  if (digits.length > 2 && digits.startsWith("63")) digits = digits.slice(2);
  else if (digits.length > 1 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, MOBILE_SUBSCRIBER_DIGITS);
}

// Canonical stored form: "+639XXXXXXXXX" (or empty). A value that cannot be
// a PH mobile (wrong length or not starting with 9) is left as typed so the
// field can show a proper validation message instead of a mangled number.
export function normalizeMobileNumber(value) {
  const digits = mobileDigits(value);
  if (!digits) return "";
  if (digits.length === MOBILE_SUBSCRIBER_DIGITS && digits.startsWith("9")) {
    return `+63${digits}`;
  }
  return String(value || "").trim();
}

// How the number reads while it is being edited: "+63 917 123 4567".
export function formatMobileDisplay(raw) {
  const digits = mobileDigits(raw);
  if (!digits) return "";
  return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`.trim();
}

// The subscriber digits only, grouped for reading ("917 123 4567"). The
// "+63" country code is rendered as a fixed prefix by the phone input.
export function formatMobileSubscriber(raw) {
  const digits = mobileDigits(raw);
  if (!digits) return "";
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`.trim();
}

