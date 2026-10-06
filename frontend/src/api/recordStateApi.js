import { apiFetch } from "../utils/logger";

const API_URL = import.meta.env.VITE_API_URL?.trim();

// Shared error shape identical to employeeApi's extractError.
async function extractError(response) {
  const errData = await response.json().catch(() => ({}));
  const message =
    errData.error || errData.message || `Server error: ${response.status}`;
  const err = new Error(message);
  err.fields = errData.fields || null;
  err.status = response.status;
  return err;
}

// ── LISTS ────────────────────────────────────────────────────────────────────

// GET /employees/state/archived — employees archived for historical reference.
export async function getArchivedEmployees() {
  const response = await apiFetch(`${API_URL}/employees/state/archived`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /employees/state/trash — employees waiting in the Trash Bin.
export async function getTrashedEmployees() {
  const response = await apiFetch(`${API_URL}/employees/state/trash`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// ── STATE TRANSITIONS ────────────────────────────────────────────────────────

// POST /employees/:id/archive — Active → Archived (data fully preserved).
export async function archiveEmployee(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/archive`, {
    method: "POST",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/restore?from=archive|trash — → Active.
export async function restoreEmployee(employeeId, from = "archive") {
  const response = await apiFetch(
    `${API_URL}/employees/${employeeId}/restore?from=${from}`,
    { method: "POST" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/:id/trash — Active or Archived → Trash Bin.
export async function trashEmployee(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/trash`, {
    method: "POST",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// DELETE /employees/:id/permanent — Trash → gone. IRREVERSIBLE.
export async function purgeEmployee(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/permanent`, {
    method: "DELETE",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// ── TRASH BIN CLEANUP ────────────────────────────────────────────────────

// POST /employees/state/trash/preview — how many trashed records a cleanup
// scope would remove. Response: { count, summary, samples: [names] }.
export async function previewTrashCleanup(scope) {
  const response = await apiFetch(`${API_URL}/employees/state/trash/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(scope),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/state/trash/restore — bulk restore selected trashed employees.
// Response: { message, restored, ids }
export async function restoreTrashBulk(ids) {
  const response = await apiFetch(`${API_URL}/employees/state/trash/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/state/archived/restore — bulk restore selected archived employees.
// Response: { message, restored, ids }
export async function restoreArchivedBulk(ids) {
  const response = await apiFetch(`${API_URL}/employees/state/archived/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/state/trash/purge — permanently delete every trashed
// record matching the scope. IRREVERSIBLE.
//   scope = { scope: "all" }
//         | { scope: "older_than", days: 30 }
//         | { scope: "before", before: "2026-08-01" }
export async function purgeTrash(scope) {
  const response = await apiFetch(`${API_URL}/employees/state/trash/purge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(scope),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}
