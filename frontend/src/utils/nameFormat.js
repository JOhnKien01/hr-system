/*
 * Employee names are entered, stored and shown in uppercase. Keeping the field
 * list here lets Add, Edit, draft-restore and display formatting agree without
 * touching non-name fields (email, address, position, descriptions, ...).
 */

const NAME_FIELDS = new Set([
  // Add form state (camelCase)
  "firstName",
  "middleName",
  "lastName",
  "maidenFirstName",
  "maidenMiddleName",
  "maidenLastName",
  // Contract form state and profile drafts (snake_case)
  "first_name",
  "middle_name",
  "last_name",
  "maiden_name",
  "maiden_first_name",
  "maiden_middle_name",
  "maiden_last_name",
]);

export const isNameField = (name) => NAME_FIELDS.has(name);

// toUpperCase keeps spaces, hyphens, apostrophes and accents intact.
export function toUpperName(value) {
  return value == null ? "" : String(value).toUpperCase();
}

export function upperNameValue(name, value) {
  return isNameField(name) ? toUpperName(value) : value;
}

// Used when a saved draft is restored: old drafts may hold mixed-case names.
export function upperNameFields(record) {
  if (!record || typeof record !== "object") return record;
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, upperNameValue(key, value)]),
  );
}
