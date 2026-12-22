
import { apiFetch } from "../utils/logger.js";
import API_URL from "./apiBase.js";
// Shared helper — extracts a readable error from any of your backend's response shapes,
// and returns a full Error object (not just a string) so field-level validation errors
// can travel with it. err.message is always a display-ready string; err.fields is either
// a { fieldName: "message" } map (set by handleValidationErrors on 400s) or null.
async function extractError(response) {
  const errData = await response.json().catch(() => ({}));

  const message =
    errData.errors?.map((e) => e.msg).join(", ") ||
    errData.error ||
    errData.message ||
    `Server error: ${response.status}`;

  const err = new Error(message);
  err.fields = errData.fields || null;
  err.status = response.status;
  return err;
}

/* ------------------------- EMPLOYEES ------------------------- */

// GET /employees — matches employeeController.getAllEmployees
// Returns active employees only (is_deleted = 0), joined with:
// personal_information, employment_statuses,
// plantilla_information, positions, area_codes, area_types,
// position_levels, assignment_information, operating_units, places_of_assignment
//
// Response: array of objects, each shaped like:
// {
//   employee_id, plantilla_item_no, position_title, full_name,
//   operating_unit_name, sex, origin_appointment, employment_status_name
// }
// origin_appointment is computed from the employee's earliest Service Record
// (date_from ASC) — the Service Record is the source of truth.
// `q` is the search term. The backend matches it against the whole official
// population (name and plantilla item number), so searching is not limited to
// the rows already downloaded by this browser.
//
// `filters` carries the Filters-panel facets (`operatingUnit`, `status`,
// `placeOfAssignment`, `sex`, `suspension`, `serviceRecord`, `tags`, `dateAdded`) and
// is applied server-side for the same reason: the list is paginated, so
// filtering in the browser would only filter the loaded page. Each value may
// be a string or an array of strings; multi-selects are sent comma-joined.
//
// `sort` / `dir` order the whole filtered set in the database (`first_name`,
// `last_name`, `plantilla_item_no`, `position_title`, `operating_unit_name`,
// `place_name`, `sex`, `employment_status_name`, `newest`, `oldest`), so a
// column sort is not limited to the rows already downloaded.
export async function getAllEmployees({ offset = 0, limit = 100, q = "", filters = {}, sort = "", dir = "" } = {}) {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });

  const search = String(q || "").trim();
  if (search) params.set("q", search);

  if (sort) {
    params.set("sort", String(sort));
    if (dir) params.set("dir", String(dir));
  }

  for (const [key, raw] of Object.entries(filters || {})) {
    const values = (Array.isArray(raw) ? raw : [raw])
      .map((value) => String(value ?? "").trim())
      .filter(Boolean);
    if (values.length) params.set(key, values.join(","));
  }

  const response = await apiFetch(`${API_URL}/employees?${params.toString()}`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);
  const result = await response.json();
  // If the result is the new object shape, return the data part
  // and attach the total as a property to the array for legacy callers if needed,
  // or return the data and let the page handle it. `stats` holds the
  // population-wide counts (by sex / employment status) computed in the
  // database, so the stat chips never count only the loaded page.
  if (result.data && Array.isArray(result.data)) {
    const data = result.data;
    data.total = result.total;
    data.stats = result.stats;
    return data;
  }
  return result;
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
// The export's roster covers the whole filtered population, not one page.
// GET /employees caps a response at 200; follow the server's own total until
// every match has been collected. A short page still advances by the rows
// actually received, so a backend that returns fewer than requested cannot
// silently truncate the list.
//
// `q`/`filters`/`sort`/`dir` describe the list being exported: the Employees
// page passes its current view, so an export of "All in view" is the whole
// matching population rather than the rows that happen to be loaded. The
// Dashboard's Plantilla Employee List calls it with no arguments.
export async function getAllOfficialEmployeesForExport({
  pageSize = 200,
  q = "",
  filters = {},
  sort = "",
  dir = "",
} = {}) {
  const query = { q, filters, sort, dir };
  const first = await getAllEmployees({ ...query, limit: pageSize, offset: 0 });
  const employees = [...first];
  const total = Number(first.total ?? employees.length);

  while (employees.length < total) {
    const page = await getAllEmployees({
      ...query,
      limit: pageSize,
      offset: employees.length,
    });
    if (!page?.length) break;
    employees.push(...page);
  }

  return employees;
}

export async function getEmployeeById(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function getDropdownOptions() {
  const response = await apiFetch(`${API_URL}/employees/dropdowns`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Plantilla items with no active official holder, used by the Full Plantilla
// Employee Data export to show vacant positions (plantilla data only).
export async function getVacantPlantillaItems() {
  const response = await apiFetch(`${API_URL}/employees/vacant-plantilla`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);
  const payload = await response.json();
  return payload.data ?? payload;
}

// POST /employees — matches employeeController.createEmployee
// Body:
// {
//   lastName, firstName, middleName, sex, dateOfBirth, tin, eligibility,
//   itemSequence, itemYear, step, positionId, salaryGrade,
//   areaCode, areaType, positionLevel,
//   ppaAttribution, operatingUnit, placeOfAssignment
// }
// Note: Original Appointment is not collected here — it is derived from the
// employee's earliest Service Record (source of truth), which is added later
// via the Service Record form.
// Response: { message, employeeId }
// On 400 validation failure: err.fields = { fieldName: "message", ... } for inline form errors
export async function createEmployee(employeeData) {
  const response = await apiFetch(`${API_URL}/employees`, { credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(employeeData),
  });

  if (!response.ok) throw await extractError(response);
  return response.json();
}

// DELETE /employees/:id — matches employeeController.deleteEmployee
// Soft delete: sets is_deleted = 1, deleted_at = NOW() — row and related data stay intact
// Response: { message }
export async function deleteEmployee(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}`, { credentials: "include",
    method: "DELETE",
  });

  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/dashboard-stats — matches employeeController.getDashboardStats
// Response: { statistics, employeeStatus, operatingUnits, gender, upcomingBirthdays, recentPromotions }
export async function getDashboardStats() {
  const response = await apiFetch(`${API_URL}/employees/dashboard-stats`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/organizational-units — matches
// organizationalUnitController.getOrganizationalUnitsOverview. Feeds the
// dashboard's Organizational Overview with the database's units and their
// plantilla items (explicit column lists, not the mock module).
// Response: { units: [{ code, name, totalPlantillaItems, plantillaItems: [
//   { id, itemNumber, positionTitle, levelCode, levelName, status }]}] }
export async function getOrganizationalUnitsOverview() {
  const response = await apiFetch(`${API_URL}/employees/organizational-units`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/dashboard/recent-promotions?period=year|all&year=YYYY — matches
// employeeController.getRecentPromotions. Genuine promotions only (the
// designation-change rule server-side); a year narrows the yearly view to that
// calendar year. An "all" response also carries the years that have promotions.
// Response: { period, year, years, promotions: [{ id, name, position, date }] }
export async function getRecentPromotions(period = "year", year = null) {
  const yearQuery = year && period === "year" ? `&year=${encodeURIComponent(year)}` : "";
  const response = await apiFetch(
    `${API_URL}/employees/dashboard/recent-promotions?period=${encodeURIComponent(period)}${yearQuery}`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function editEmployee(employeeId, employeeData) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}`, { credentials: "include",
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(employeeData),
  });

  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/:id/service-record — full ordered service record history
export async function getServiceRecordHistory(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/service-record`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/service-record — append a new service record entry (ledger-style)
export async function appendServiceRecord(employeeId, recordData) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/service-record`, { credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(recordData),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/service-record/previous — add existing historical entries
export async function addPreviousServiceRecord(employeeId, recordData) {
  const records = (recordData.records || []).map((record) => ({
    ...record,
    salary: normalizeSalaryValue(record.salary),
  }));
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/service-record/previous`, { credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...recordData, records }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/:id/service-record/separation — saved end-of-service details
// ({ separation: {...} | null })
export async function getServiceRecordSeparation(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/service-record/separation`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// DELETE /employees/:id/service-record/separation — discard saved details
// `passcode` is re-verified by the server before the details are removed.
export async function removeServiceRecordSeparation(employeeId, passcode) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/service-record/separation`, {
    credentials: "include",
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// PUT /employees/:id/service-record/:srId — update one service record entry
// `passcode` is re-verified by the server before the correction is written.
export async function updateServiceRecord(employeeId, srId, recordData, passcode) {
  const payload = {
    ...recordData,
    salary: normalizeSalaryValue(recordData.salary),
    passcode,
  };
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/service-record/${srId}`, { credentials: "include",
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

function normalizeSalaryValue(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const numericValue = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(numericValue) ? numericValue : value;
}

// ──────────────────────── SUSPENSIONS ────────────────────────

// GET /employees/:id/suspensions — full suspension history, newest first.
// Each row: { suspension_id, personnel_id, start_date, end_date, remarks, created_at }
export async function getSuspensions(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/suspensions`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/suspensions — add a suspension record.
// Body: { suspension_start, suspension_end?, remarks? } (YYYY-MM-DD dates)
export async function createSuspension(employeeId, suspensionData) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/suspensions`, { credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(suspensionData),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// PUT /employees/:id/suspensions/:suspensionId — update one suspension record.
export async function updateSuspension(employeeId, suspensionId, suspensionData) {
  const response = await apiFetch(
    `${API_URL}/employees/${employeeId}/suspensions/${suspensionId}`,
    {
      credentials: "include",
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(suspensionData),
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/suspensions/:suspensionId/remove — soft-remove one
// suspension record: it stays in history (Served or Lifted) but no longer
// counts as the employee's current suspension. The optional reason is
// recorded in the audit history, the action and removal date on the row, and
// the backend drops the linked Service Record entry in the same transaction.
// `removalDate` is the date the administrator actually lifted the suspension.
export async function removeSuspension(employeeId, suspensionId, reason = "", action = "", removalDate = "") {
  const response = await apiFetch(
    `${API_URL}/employees/${employeeId}/suspensions/${suspensionId}/remove`,
      { credentials: "include",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, action, removalDate }),
      },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// DELETE /employees/:id/suspensions/:suspensionId — permanently delete one
// already-removed suspension history record. Live suspensions must use the
// soft-remove endpoint above so they stay in history.
export async function deleteSuspension(employeeId, suspensionId) {
  const response = await apiFetch(
    `${API_URL}/employees/${employeeId}/suspensions/${suspensionId}`,
    { credentials: "include", method: "DELETE" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function clearDerivedSuspension(employeeId, serviceRecordId) {
  const response = await apiFetch(
    `${API_URL}/employees/${employeeId}/suspensions/derived/${serviceRecordId}`,
    { credentials: "include", method: "DELETE" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/service-record/:srId/void — void one service record
// entry. Records are never physically deleted; the reason and before/after
// values are kept in the service_record_audit trail.
export async function voidServiceRecord(employeeId, srId, reason, passcode) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/service-record/${srId}/void`, { credentials: "include",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason, passcode }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

