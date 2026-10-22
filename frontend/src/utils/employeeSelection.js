// The employee selection behind the Full Employee Data export: which
// employees the export covers, and how the picker behaves.
//
// The selection is kept by employee id and is independent of the search
// query — searching only changes what is visible, never what is selected.

/**
 * The employees matching a search query.
 *
 * The query is matched against the full name, the first and last name and
 * the employee id, so "dela cruz", "juan", "juan cruz" and "2843" all find
 * the same record.
 */
export function filterEmployees(employees = [], query = "") {
  const needle = String(query).trim().toLowerCase();
  if (!needle) return employees;

  return employees.filter((employee) =>
    [
      employee.full_name,
      employee.first_name,
      employee.last_name,
      employee.middle_name,
      employee.employee_id,
    ]
      .filter((value) => value !== null && value !== undefined && value !== "")
      .some((value) => String(value).toLowerCase().includes(needle)),
  );
}

// Adds or removes one employee, keeping the other selections.
export function toggleEmployee(selectedIds = [], employeeId) {
  return selectedIds.includes(employeeId)
    ? selectedIds.filter((id) => id !== employeeId)
    : [...selectedIds, employeeId];
}

/**
 * Selects or clears every employee in the current search result.
 *
 * Only the filtered employees are touched: employees selected outside the
 * current search keep their selection.
 */
export function toggleAllFiltered(selectedIds = [], filteredIds = [], select) {
  if (select) {
    return [...new Set([...selectedIds, ...filteredIds])];
  }

  const filtered = new Set(filteredIds);
  return selectedIds.filter((id) => !filtered.has(id));
}

// The "3 of 10 employees selected" summary.
export function selectionSummary(selectedIds = [], employees = []) {
  const known = new Set(employees.map((employee) => employee.employee_id));
  const selected = selectedIds.filter((id) => known.has(id)).length;

  return {
    selected,
    total: employees.length,
    label: `${selected} of ${employees.length} ${
      employees.length === 1 ? "employee" : "employees"
    } selected`,
  };
}
