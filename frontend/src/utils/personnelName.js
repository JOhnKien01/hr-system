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

export const SUFFIX_FIELDS = new Set(["suffix_name", "suffixName"]);

export function isSuffixField(name) {
  return SUFFIX_FIELDS.has(name);
}

// Canonical, consistent formatting for a name suffix. Plain text is uppercased;
// well-known suffixes are normalized so "jr"/"jr." both become "JR.",
// "sr"/"sr." become "SR.", and roman-numeral suffixes (II, III, IV, V, ...)
// are uppercase without a trailing period. Unrecognized values are simply
// uppercased and trimmed so uncommon suffixes are still accepted.
export function formatSuffix(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";

  const upper = raw.toUpperCase().replace(/\s+/g, " ");
  const noPeriod = upper.replace(/\./g, "").trim();

  const map = {
    JR: "JR.",
    JUNIOR: "JR.",
    SR: "SR.",
    SENIOR: "SR.",
    II: "II",
    "2": "II",
    SECOND: "II",
    III: "III",
    "3": "III",
    THIRD: "III",
    IV: "IV",
    "4": "IV",
    FOURTH: "IV",
    V: "V",
    "5": "V",
    FIFTH: "V",
    VI: "VI",
    "6": "VI",
    VII: "VII",
    "7": "VII",
    VIII: "VIII",
    "8": "VIII",
    IX: "IX",
    "9": "IX",
    X: "X",
    "10": "X",
  };

  if (Object.prototype.hasOwnProperty.call(map, noPeriod)) {
    return map[noPeriod];
  }

  // Roman-numeral-like tokens never carry a trailing period.
  if (/^[IVXLCDM]+$/.test(noPeriod) && noPeriod === upper.replace(/\./g, "")) {
    return noPeriod;
  }

  if (/^JR\.?$/.test(upper)) return "JR.";
  if (/^SR\.?$/.test(upper)) return "SR.";

  return upper;
}

// Aliases kept for callers/tests that use a different name.
export const normalizeSuffix = formatSuffix;
export const formatSuffixName = formatSuffix;
export const suffixFormat = formatSuffix;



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
