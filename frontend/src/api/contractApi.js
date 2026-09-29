import { apiFetch } from "../utils/logger";

const API_URL = import.meta.env.VITE_API_URL?.trim();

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
export async function getContractEmployees() {
  const response = await apiFetch(`${API_URL}/employees/contract`);
  if (!response.ok) throw await extractError(response);
  return response.json();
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

// ── ARCHIVE / TRASH LISTS ────────────────────────────────────────────────────

// GET /employees/state/contracts/archived — archived contracts (Archive tab).
export async function getArchivedContracts() {
  const response = await apiFetch(`${API_URL}/employees/state/contracts/archived`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/state/contracts/trash — trashed contracts (Trash Bin tab).
export async function getTrashedContracts() {
  const response = await apiFetch(`${API_URL}/employees/state/contracts/trash`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// NOTE: creating a contract goes through employeeApi.createEmployee (the same
// POST /employees endpoint, with employmentType: "Contract"), and archiving /
// trashing / restoring / purging reuse the recordStateApi functions — contracts
// are personnel rows, so the state endpoints apply to them unchanged.
