/*
 * Name-field behavior shared by every personnel creation and edit form.
 *
 * The forms keep their own markup (the Add Employee, COS/JO and profile edit
 * forms each have their own field styling), but they must agree on when the
 * optional maiden-name and suffix sections are offered. Keep those rules here
 * so a change is made once.
 */

// personnel.suffix_name is VARCHAR(50) (migration
// migrate_personnel_suffix_name.js). Plain text, like the Position History
// manual-holder form, so uncommon suffixes are not blocked.
export const SUFFIX_MAX = 50;

const civilStatus = (values) =>
  String(values?.civil_status ?? values?.civilStatus ?? values?.civil_status_code ?? "").trim();

// Maiden name is only offered for married female personnel. Values are kept in
// form state when the section is hidden so changing Sex/Civil Status never
// silently erases entered information.
export function showMaidenName(values) {
  return String(values?.sex ?? "").trim() === "Female" && civilStatus(values) === "Married";
}

// Kept for callers that still import it; the married-only rule means the
// separate "Married?" hint is no longer shown.
export function showMaidenNameHint() {
  return false;
}

export function hasMaidenNameValue(values) {
  return Boolean(
    values?.maiden_first_name || values?.maiden_middle_name || values?.maiden_last_name ||
    values?.maidenFirstName || values?.maidenMiddleName || values?.maidenLastName,
  );
}

export function hasSuffixValue(values) {
  return Boolean(String(values?.suffix_name ?? values?.suffixName ?? "").trim());
}

// Inline styling for the collapsible toggle, shared by the forms that render
// it so the control looks the same everywhere. Kept out of the design system's
// stylesheets because it is a text-only disclosure control, not a form field.
export const maidenToggleStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: "4px",
  background: "transparent",
  border: "none",
  padding: "4px 0",
  margin: "0 0 8px 0",
  cursor: "pointer",
  color: "var(--primary-color)",
  fontSize: "13px",
  fontWeight: 500,
  alignSelf: "flex-start",
};

export const maidenHintStyle = {
  margin: "0 0 8px 0",
  color: "var(--text-muted)",
  fontSize: "12px",
};
