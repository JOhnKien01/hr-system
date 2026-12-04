import { apiFetch } from "../utils/logger";
import API_URL from "./apiBase.js";

// Leave Ledger API. Every balance shown by the UI is calculated by the backend
// from employee_leave_ledger rows; the client never sends a balance.
async function extractError(response) {
  const data = await response.json().catch(() => ({}));
  const error = new Error(
    data.error || data.message || `Server error: ${response.status}`,
  );
  error.status = response.status;
  error.fields = data.fields || null;
  return error;
}

function yearQuery(year) {
  return year ? `?year=${encodeURIComponent(year)}` : "";
}

// GET /employees/:id/leave-ledger?year=YYYY
export async function getEmployeeLeaveLedger(employeeId, year) {
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-ledger${yearQuery(year)}`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/:id/leave-attendance?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
// Days present for a covered period, derived by the server from the employee's
// recorded leave (the HRIS has no biometric attendance feed).
export async function getLeaveAttendance(employeeId, startDate, endDate) {
  const query = `?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-attendance${query}`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/:id/leave-balance?year=YYYY
export async function getEmployeeLeaveBalance(employeeId, year) {
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-balance${yearQuery(year)}`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/leave-ledger
export async function createLeaveLedgerEntry(employeeId, entry) {
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-ledger`,
    {
      credentials: "include",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// PUT /employees/:id/leave-ledger/:entryId — edits a manually entered line in
// place. The values before the edit are kept server-side in the entry's change
// history; the client sends only the corrected fields plus a reason.
export async function editLeaveLedgerEntry(employeeId, entryId, entry) {
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-ledger/${encodeURIComponent(entryId)}`,
    {
      credentials: "include",
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// DELETE /employees/:id/leave-ledger/:entryId — removes the whole entry (both
// lines of a grouped VL+SL row) from the ledger. The server voids it and keeps
// its values in the change history, so the client sends the required reason.
export async function deleteLeaveLedgerEntry(employeeId, entryId, payload) {
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-ledger/${encodeURIComponent(entryId)}`,
    {
      credentials: "include",
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/:id/leave-ledger/:entryId/history
export async function getLeaveEntryHistory(employeeId, entryId) {
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-ledger/${encodeURIComponent(entryId)}/history`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/leave-ledger/summary?year=YYYY
export async function getLeaveLedgerSummary(year) {
  const response = await apiFetch(
    `${API_URL}/employees/leave-ledger/summary${yearQuery(year)}`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/leave-entitlements — annual allowances for the categories
// that have no ledger account (FL/ML, SPL, Wellness).
export async function getLeaveEntitlements() {
  const response = await apiFetch(`${API_URL}/employees/leave-entitlements`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// PUT /employees/leave-entitlements/:code
export async function updateLeaveEntitlement(code, annualDays) {
  const response = await apiFetch(
    `${API_URL}/employees/leave-entitlements/${encodeURIComponent(code)}`,
    {
      credentials: "include",
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ annualDays }),
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/leave-accrual
export async function createEmployeeLeaveAccrual(employeeId, period) {
  const response = await apiFetch(
    `${API_URL}/employees/${encodeURIComponent(employeeId)}/leave-accrual`,
    {
      credentials: "include",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ period }),
    },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}
