// Helpers that read values off an employee record.
//
// The export modules (CSV / PDF / XLSX) each render the record differently
// but must read it the same way, so the record's odd shapes live here.

/**
 * The employee record carries the employee's latest suspension as a list (the
 * API normalizes the single row into an array). The flat export fields read
 * the first entry; a record without a suspension returns null.
 */
export function latestSuspension(employee) {
  const value = employee?.suspension;
  const first = Array.isArray(value) ? value[0] : value;
  return first && typeof first === "object" ? first : null;
}
