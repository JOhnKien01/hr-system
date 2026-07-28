const API_URL = import.meta.env.VITE_API_URL?.trim() || 'http://localhost:5000/api';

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

// POST /employees — matches employeeController.createEmployee
// Body: lastName, firstName, middleName, sex, dateOfBirth, tin,
//       plantillaItemId, dateOriginalAppointment, status, eligibility,
//       operatingUnit, placeOfAssignment, ppaAttribution, effectiveDate
// Response: { message, employeeId }
export async function createEmployee(employeeData) {
  const payload = {
    ...employeeData,
    plantillaItemId: Number(employeeData.plantillaItemId),
  };

  const response = await fetch(`${API_URL}/employees`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// GET /employees/:id — matches employeeController.getEmployee
// Response: single flat row —
// { employee_id, last_name, first_name, middle_name, sex, date_of_birth,
//   plantilla_item_no, position_title, salary_grade, step, level, type,
//   date_original_appointment, date_last_promotion, status, eligibility,
//   operating_unit, place_of_assignment, ppa_attribution }
export async function getEmployee(employeeId) {
  const response = await fetch(`${API_URL}/employees/${employeeId}`);
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

/* ------------------------- APPOINTMENTS ------------------------- */

// GET /employees/:id/appointments — matches appointmentController.getAppointmentHistory
// Response: array of rows —
// [{ appointment_id, date_original_appointment, date_last_promotion,
//    status, eligibility, plantilla_item_no, position_title, salary_grade, step }]
export async function getAppointmentHistory(employeeId) {
  const response = await fetch(`${API_URL}/employees/${employeeId}/appointments`);
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// POST /employees/:id/appointments — matches appointmentController.addAppointment
// Body: plantillaItemId, dateOriginalAppointment, status, eligibility
// Response: { message, appointmentId }
// Use this for re-assigning/promoting an existing employee to a new plantilla item,
// instead of createEmployee (which always creates a brand-new employee row too)
export async function addAppointment(employeeId, appointmentData) {
  const payload = {
    ...appointmentData,
    plantillaItemId: Number(appointmentData.plantillaItemId),
  };

  const response = await fetch(`${API_URL}/employees/${employeeId}/appointments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

/* ------------------------- PLANTILLA ITEMS ------------------------- */

// GET /plantilla-items — matches plantillaController.getAllPlantillaItems
// Response: array of rows —
// [{ plantilla_item_id, plantilla_item_no, position_title, salary_grade, step, level, type }]
export async function getPlantillaItems() {
  const response = await fetch(`${API_URL}/plantilla-items`);
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// POST /plantilla-items — matches plantillaController.createPlantillaItem
// Body: positionCode, itemSequence, itemYear, positionTitle, salaryGrade, step, level, type
// (office_code defaults to 'OSEC-DOTrB' in the DB — not sent from frontend)
// Response: { message, plantillaItemId, plantillaItemNo }
export async function createPlantillaItem(plantillaData) {
  const payload = {
    ...plantillaData,
    itemSequence: Number(plantillaData.itemSequence),
    itemYear: Number(plantillaData.itemYear),
    salaryGrade: Number(plantillaData.salaryGrade),
    step: Number(plantillaData.step),
  };

  const response = await fetch(`${API_URL}/plantilla-items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}