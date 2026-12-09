import { formatSuffix } from "./personnelName.js";
export { formatSuffix, normalizeSuffix, formatSuffixName, suffixFormat } from "./personnelName.js";

/**
 * Cleans UI display strings to remove stray double-quote characters (") and
 * typographic quote marks that may have been persisted from imported data.
 * Used for labels shown in filters/dropdowns — values are intentionally left
 * untouched so lookups still match the stored data.
 */
export function cleanDisplayLabel(label) {
  if (typeof label !== "string") return label;
  return label
    .replace(/^"+|"+$/g, "")
    .replace(/[“”]/g, "")
    .trim();
}

// The suffix is its own column (personnel.suffix_name). Legacy rows may still
// carry it at the end of last_name, so only append the column value when the
// surname does not already end with it — that is what prevents "JR. JR.".
function storedSuffix(employee) {
  return formatSuffix(employee?.suffix_name || employee?.suffixName || "");
}

function suffixToAppend(surname, suffix) {
  if (!suffix) return "";
  const clean = (value) => value.replace(/[.,]/g, "").toUpperCase();
  return clean(surname).endsWith(clean(suffix)) ? "" : suffix;
}

/**
 * Builds a display name from the separate name fields the employee API
 * returns: "First Middle Last Suffix" (e.g. "Evelyn Sapuay Dela Rosa Jr.").
 * Falls back to the pre-composed full_name when the parts are missing, so
 * snapshot records (e.g. the Archive page) still render a readable name.
 */
export function formatEmployeeName(employee) {
  if (!employee) return "";

  const given = (employee.first_name || "").trim();
  const middle = (employee.middle_name || "").trim();
  const surname = (employee.last_name || "").trim();

  if (!given && !middle && !surname) {
    return (employee.full_name || "").trim();
  }

  return [given, middle, surname, suffixToAppend(surname, storedSuffix(employee))]
    .filter(Boolean)
    .join(" ");
}

/**
 * Structured name parts for display and sorting. Names are never split on
 * spaces: first_name, middle_name and last_name are separate fields, so
 * multi-word names and any suffix stored with the surname (e.g. "JR.") stay
 * intact.
 */
function structuredNameParts(employee) {
  return {
    given: (employee?.first_name || "").trim(),
    middle: (employee?.middle_name || "").trim(),
    surname: (employee?.last_name || "").trim(),
  };
}

/**
 * Last-name-first display used while sorting by last name:
 * "SURNAME, GIVEN MIDDLE" (e.g. "ASUNCION, JOHN PAUL N"). Falls back to the
 * regular display when no surname is stored, so snapshot rows stay readable.
 */
export function formatEmployeeNameByLastName(employee) {
  if (!employee) return "";

  const { given, middle, surname } = structuredNameParts(employee);
  if (!surname) return formatEmployeeName(employee);

  const rest = [given, middle].filter(Boolean).join(" ");
  const suffix = suffixToAppend(surname, storedSuffix(employee));

  if (!rest) return [surname, suffix].filter(Boolean).join(" ");
  return `${surname}, ${[rest, suffix].filter(Boolean).join(" ")}`;
}

/**
 * Collation key for the first-name and last-name sort modes. "first_name"
 * orders by given name, then surname, then middle name; "last_name" orders by
 * surname, then given name, then middle name. Missing structured fields fall
 * back to the composed full_name so imported/snapshot rows still sort.
 */
export function employeeNameSortValue(employee, mode) {
  const { given, middle, surname } = structuredNameParts(employee);
  const fallback = (employee?.full_name || "").trim();

  if (mode === "first_name") {
    if (!given && !middle && !surname) return fallback;
    return [given, surname, middle].filter(Boolean).join(" ");
  }

  if (!surname && !given && !middle) return fallback;
  return [surname, given, middle].filter(Boolean).join(" ");
}

/**
 * Case-insensitive, locale-aware comparison shared by both name sort modes.
 * Equal names keep their existing relative order (Array#sort is stable), so
 * turning a sort off restores the backend default order.
 */
export function compareEmployeeNames(a, b, mode, direction = "asc") {
  const factor = direction === "desc" ? -1 : 1;

  const comparison = employeeNameSortValue(a, mode).localeCompare(
    employeeNameSortValue(b, mode),
    undefined,
    { numeric: true, sensitivity: "base" },
  );

  // Equal names yield 0 regardless of direction (never -0).
  return comparison === 0 ? 0 : comparison * factor;
}

/**
 * Collation key for surname-aware sorting: compares by surname first,
 * then given name, then middle name — so "Dela Cruz, Ana" sorts next to
 * "Dela Cruz, Bea" regardless of their middle names.
 */
export function employeeNameSortKey(employee) {
  const surname = (employee?.last_name || "").trim().toLowerCase();
  const given = (employee?.first_name || "").trim().toLowerCase();
  const middle = (employee?.middle_name || "").trim().toLowerCase();

  // Fall back to full_name so snapshot records still sort sensibly.
  if (!surname && !given && !middle) {
    return (employee?.full_name || "").trim().toLowerCase();
  }

  return `${surname} ${given} ${middle}`;
}