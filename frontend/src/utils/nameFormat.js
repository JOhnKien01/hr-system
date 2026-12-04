/*
 * Employee data values are entered, stored and shown in uppercase. Free-text
 * fields are uppercased at input, draft-restore and save; enum-like selections
 * (sex, civil status, citizenship, employment status) keep their canonical
 * stored values for backend validation and are uppercased only for display.
 */

import { formatSuffix, isSuffixField } from "./personnelName.js";

const NAME_FIELDS = new Set([
  // Add form state (camelCase)
  "firstName",
  "middleName",
  "lastName",
  "maidenFirstName",
  "maidenMiddleName",
  "maidenLastName",
  // Optional name suffix (Jr., Sr., II, III, IV)
  "suffixName",
  // Contract form state and profile drafts (snake_case)
  "first_name",
  "middle_name",
  "last_name",
  "suffix_name",
  "maiden_name",
  "maiden_first_name",
  "maiden_middle_name",
  "maiden_last_name",
]);

// Free-text employee data with no backend enum allowlist, so it is safe to
// store uppercase. Email, phone, TIN, dates, IDs and enum values stay canonical.
const UPPER_TEXT_FIELDS = new Set([
  ...NAME_FIELDS,
  "birthplace",
  "eligibility",
  "position",
  "positionTitle",
  // Add forms use camelCase; profile drafts and payloads use snake_case.
  "residentialAddress",
  "residential_address",
]);

export const isNameField = (name) => NAME_FIELDS.has(name);
export const isUpperTextField = (name) => UPPER_TEXT_FIELDS.has(name);

// Re-export the shared suffix formatter under the common names so callers can
// import it from either utility module.
export {
  formatSuffix,
  normalizeSuffix,
  formatSuffixName,
  suffixFormat,
  isSuffixField,
} from "./personnelName.js";


// toUpperCase keeps spaces, hyphens, apostrophes and accents intact.
export function toUpperName(value) {
  return value == null ? "" : String(value).toUpperCase();
}

// Display formatting for any employee data value (dates, status labels, ...).
export function toUpperText(value) {
  return toUpperName(value);
}

export function upperNameValue(name, value) {
  if (isSuffixField(name)) return formatSuffix(value);
  return isNameField(name) ? toUpperName(value) : value;
}

// Used when a saved draft is restored: old drafts may hold mixed-case names.
export function upperNameFields(record) {
  if (!record || typeof record !== "object") return record;
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, upperNameValue(key, value)]),
  );
}

export function upperTextValue(name, value) {
  if (isSuffixField(name)) return formatSuffix(value);
  return isUpperTextField(name) ? toUpperName(value) : value;
}

export function upperTextFields(record) {
  if (!record || typeof record !== "object") return record;
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, upperTextValue(key, value)]),
  );
}

// Uppercase dropdown labels for display while leaving option values untouched,
// so enum values sent to the API stay valid.
export function upperOptions(options) {
  if (!Array.isArray(options)) return options;
  return options.map((option) =>
    option && typeof option === "object" && "label" in option
      ? { ...option, label: toUpperName(option.label) }
      : option,
  );
}
