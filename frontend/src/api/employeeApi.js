const API_URL = import.meta.env.VITE_API_URL?.trim() || 'http://localhost:5000/api';

if (!API_URL) {
  throw new Error('VITE_API_URL is not set. Check your .env file.');
}



// Shared helper — extracts a readable error message from any of your backend's response shapes
async function extractError(response) {
  const errData = await response.json().catch(() => ({}));
  return (
    errData.errors?.map((e) => e.msg).join(", ") ||
    errData.error ||
    errData.message ||
    `Server error: ${response.status}`
  );
}

/* ------------------------- EMPLOYEES ------------------------- */

// GET /employees — matches employeeController.getAllEmployees
// Returns active employees only (is_deleted = 0), joined with:
// personal_information, appointment_information, employment_statuses,
// plantilla_information, positions, area_codes, area_types,
// position_levels, assignment_information, operating_units, places_of_assignment
//
// Response: array of objects, each shaped like:
// {
//   employee_id, plantilla_item_no, position_title, full_name,
//   operating_unit_name, sex, origin_appointment, employment_status_name
// }
export async function getAllEmployees() {
  const response = await fetch(`${API_URL}/employees`);
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// GET /employees/:id — matches employeeController.getEmployeeById
// Returns the full detail record for a single employee (BASE_EMPLOYEE_QUERY), including:
// {
//   employee_id, last_name, first_name, middle_name, sex, date_of_birth, tin, eligibility,
//   origin_appointment, last_promotion, employment_status_code, employment_status_name,
//   plantilla_item_no, plantilla_year, step, position_id, position_code, position_title, salary_grade,
//   area_code, area_name, area_type_code, area_type_name,
//   position_level_code, position_level_name,
//   p_pa_attribute, operating_unit_id, operating_unit_name,
//   place_id, place_name
// }
export async function getEmployeeById(employeeId) {
  const response = await fetch(`${API_URL}/employees/${employeeId}`);
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// POST /employees — matches employeeController.createEmployee
// Body:
// {
//   lastName, firstName, middleName, sex, dateOfBirth, tin, eligibility,
//   dateOriginalAppointment, dateOfLastPromotion, status,
//   itemSequence, itemYear, step, positionId, salaryGrade,
//   areaCode, areaType, positionLevel,
//   ppaAttribution, operatingUnit, placeOfAssignment
// }
// Response: { message, employeeId }
export async function createEmployee(employeeData) {
  const response = await fetch(`${API_URL}/employees`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(employeeData),
  });

  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// DELETE /employees/:id — matches employeeController.deleteEmployee
// Soft delete: sets is_deleted = 1, deleted_at = NOW() — row and related data stay intact
// Response: { message }
export async function deleteEmployee(employeeId) {
  const response = await fetch(`${API_URL}/employees/${employeeId}`, {
    method: "DELETE",
  });

  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

export async function getDropdownOptions() {
  const response = await fetch(`${API_URL}/employees/dropdowns`);
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// GET /dashboard — matches employeeController.getDashboardStats
// Response: { statistics, employeeStatus, operatingUnits, gender, upcomingBirthdays, recentPromotions }
export async function getDashboardStats() {
  const response = await fetch(`${API_URL}/dashboard`);
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}