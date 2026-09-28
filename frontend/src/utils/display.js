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

/**
 * Builds a Surname-first display name from the separate name fields the
 * employee API returns: "Surname Given Middle" (e.g. "Dela Cruz Juan Santos").
 * Falls back to the pre-composed full_name when the parts are missing, so
 * snapshot records (e.g. the Archive page) still render a readable name.
 */
export function formatEmployeeName(employee) {
  if (!employee) return "";

  const surname = (employee.last_name || "").trim();
  const given = (employee.first_name || "").trim();
  const middle = (employee.middle_name || "").trim();

  if (!surname && !given && !middle) {
    return (employee.full_name || "").trim();
  }

  return [surname, given, middle].filter(Boolean).join(" ");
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