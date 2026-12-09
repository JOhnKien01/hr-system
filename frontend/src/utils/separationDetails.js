/**
 * Display model for an employee's end-of-service details (the separation
 * information saved by the Add Service Record form).
 *
 * The section is shown only when the employee actually has saved details,
 * and a field that was never filled in is left out instead of being replaced
 * with an invented placeholder value.
 */
export function buildSeparationDetails(separation) {
  const date = separation?.separation_date || "";
  const reason = separation?.separation_reason || "";

  return {
    show: Boolean(date || reason),
    date,
    reason,
  };
}
