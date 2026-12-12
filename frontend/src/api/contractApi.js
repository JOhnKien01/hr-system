import { apiFetch } from "../utils/logger";
import API_URL from "./apiBase.js";

// Shared error shape identical to employeeApi's extractError.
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

// ── ACTIVE LIST ──────────────────────────────────────────────────────────────

// GET /employees/contract — active Contract of Service / Job Order personnel
// joined with contract_information (dates) and contract_employment_types.
// Each row: { employee_id, full_name, first_name, middle_name, last_name, sex,
// date_of_birth, civil_status, citizenship, tin_id, email, contact_number,
// employment_status_name, engagement_date, separation_date, separation_cause }
export async function getContractEmployees({ offset = 0, limit = 100 } = {}) {
  const response = await apiFetch(`${API_URL}/employees/contract?offset=${offset}&limit=${limit}`);
  if (!response.ok) throw await extractError(response);
  const result = await response.json();
  // If the result is the new object shape, return the data part
  // and attach the total as a property to the array for legacy callers if needed,
  // or return the data and let the page handle it.
  if (result.data && Array.isArray(result.data)) {
    const data = result.data;
    data.total = result.total;
    return data;
  }
  return result;
}

// ── SINGLE RECORD (profile page) ─────────────────────────────────────────────

export async function getContractEmployeeById(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/contract/${employeeId}`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// PUT /employees/contract/:id — save profile edits (personal + contact +
// contract dates + Job Order / Contract of Service type) in one request.
export async function updateContractEmployee(employeeId, data) {
  const response = await apiFetch(`${API_URL}/employees/contract/${employeeId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// ── MANAGE CONTRACT (renew / do not renew) ───────────────────────────────────

// POST /employees/contract/:id/decision — one call for both decisions.
// Body (renew):  { action: "renew", engagement_date, separation_date,
//                  employment_status_name? }
// Body (no renewal): { action: "do_not_renew", separation_cause,
//                      separation_date }
export async function decideContractRenewal(employeeId, decision) {
  const response = await apiFetch(`${API_URL}/employees/contract/${employeeId}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(decision),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/contract/:id/service-records — EVERY contract period this
// personnel has held, chronological (is_current flags the latest). Works for
// archived records too. This is what the Contract History tab renders.
export async function getContractServiceRecords(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/contract/${employeeId}/service-records`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// DELETE /employees/contract/:id/service-records/:recordId — remove one
// contract period from this employee's history. `passcode` is re-verified by
// the server before the period is removed.
export async function deleteContractServiceRecord(employeeId, recordId, passcode) {
  const response = await apiFetch(
    `${API_URL}/employees/contract/${employeeId}/service-records/${recordId}`,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
      credentials: "include",
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// PUT /employees/contract/:id/service-records/:recordId — correct an existing
// contract period (historical edit), without creating a new record.
// `passcode` is re-verified by the server before the correction is written.
export async function updateContractServiceRecord(employeeId, recordId, data, passcode) {
  const response = await apiFetch(
    `${API_URL}/employees/contract/${employeeId}/service-records/${recordId}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, passcode }),
      credentials: "include",
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// The state list endpoints are paginated: { total, limit, offset, data }.
// Callers (Archive / Trash Bin) work with the array, so unwrap it and keep the
// server's total on the array — same shape getContractEmployees returns.
function unwrapList(result) {
  if (result && Array.isArray(result.data)) {
    const data = result.data;
    data.total = result.total;
    return data;
  }
  return result;
}

// Query string for a paginated list: page window plus the optional server-side
// search (`q`) and ordering (`sort`/`dir`), matching recordStateApi's lists.
function listParams({
  offset = 0,
  limit = 100,
  q = "",
  sort = null,
  dir = "asc",
  filters = null,
} = {}) {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  if (q) params.set("q", q);
  // Advanced-filter facets ({ key: [values] }) travel as comma-joined lists;
  // the server applies them to the whole archived set.
  if (filters && typeof filters === "object") {
    for (const [key, values] of Object.entries(filters)) {
      const list = (Array.isArray(values) ? values : [values]).filter(Boolean);
      if (list.length) params.set(key, list.join(","));
    }
  }
  if (sort) {
    params.set("sort", sort);
    params.set("dir", dir === "desc" ? "desc" : "asc");
  }
  return params.toString();
}

// GET /employees/state/contracts/archived — archived contracts (Archive tab).
export async function getArchivedContracts(query = {}) {
  const response = await apiFetch(
    `${API_URL}/employees/state/contracts/archived?${listParams(query)}`,
  );
  if (!response.ok) throw await extractError(response);
  return unwrapList(await response.json());
}

// GET /employees/state/contracts/trash — trashed contracts (Trash Bin tab).
export async function getTrashedContracts(query = {}) {
  const response = await apiFetch(
    `${API_URL}/employees/state/contracts/trash?${listParams(query)}`,
  );
  if (!response.ok) throw await extractError(response);
  return unwrapList(await response.json());
}

// NOTE: creating a contract goes through employeeApi.createEmployee (the same
// POST /employees endpoint, with employmentType: "Contract"), and archiving /
// trashing / restoring / purging reuse the recordStateApi functions — contracts
// are personnel rows, so the state endpoints apply to them unchanged.
