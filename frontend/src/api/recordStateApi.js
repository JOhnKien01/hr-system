import { apiFetch } from "../utils/logger";
import API_URL from "./apiBase.js";

// Shared error shape identical to employeeApi's extractError.
async function extractError(response) {
  const errData = await response.json().catch(() => ({}));
  const message =
    errData.error || errData.message || `Server error: ${response.status}`;
  const err = new Error(message);
  err.fields = errData.fields || null;
  // Plantilla-conflict payloads (409s from the restore endpoints) carry the
  // real details the validation dialog renders.
  err.conflict = errData.conflict || null;
  err.conflicts = errData.conflicts || null;
  err.status = response.status;
  return err;
}

// User-facing restore error text: any 5xx response is a raw server error the
// UI must not show — swap in a readable fallback. Used by every restore
// call site so one rule covers the whole restore workflow.
export function friendlyRestoreError(err) {
  if (!err || err.status >= 500 || !err.message) {
    return "The restoration could not be completed because of an unexpected server error. Please try again.";
  }
  return err.message;
}

// Maps a failed restore onto the props RestoreConflictDialog expects:
// { conflict, message, details, note }. Single restores carry `conflict`,
// bulk restores carry `conflicts`; details rows without data are dropped by
// the dialog, so a malformed response can only ever shrink the dialog
// content. `noteWhenConflict` is attached only for real plantilla conflicts.
export function restoreErrorPayload(err, noteWhenConflict = null) {
  const details = [];
  if (err?.conflict) {
    details.push(
      { label: "Plantilla Number", value: err.conflict.plantilla_item },
      { label: "Position", value: err.conflict.position_title },
      { label: "Currently Assigned To", value: err.conflict.occupant_name },
    );
  } else if (Array.isArray(err?.conflicts) && err.conflicts.length) {
    const [first, ...rest] = err.conflicts;
    details.push(
      { label: "Employee", value: first.full_name },
      { label: "Plantilla Number", value: first.plantilla_item },
      { label: "Position", value: first.position_title },
      { label: "Currently Assigned To", value: first.occupant_name },
    );
    if (rest.length) {
      details.push({ label: "Also Blocked", value: rest.map((c) => c.full_name).join(", ") });
    }
  }
  const conflict = Boolean(err?.conflict || details.length);
  return {
    conflict,
    message: friendlyRestoreError(err),
    details,
    note: conflict ? noteWhenConflict : null,
  };
}

// ── LISTS ────────────────────────────────────────────────────────────────────

// The state list endpoints are paginated: { total, limit, offset, data }.
// Callers (Archive / Trash Bin) work with the array, so unwrap it and keep the
// server's total on the array — same shape getAllEmployees returns.
function unwrapList(result) {
  if (result && Array.isArray(result.data)) {
    const data = result.data;
    data.total = result.total;
    return data;
  }
  return result;
}

// Query string for a paginated list: page window plus the optional server-side
// search (`q`) and ordering (`sort`/`dir`). The state lists are paged, so those
// belong in SQL — filtering the loaded page in the browser would miss rows.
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

// GET /employees/state/archived — employees archived for historical reference.
export async function getArchivedEmployees(query = {}) {
  const response = await apiFetch(
    `${API_URL}/employees/state/archived?${listParams(query)}`,
  );
  if (!response.ok) throw await extractError(response);
  return unwrapList(await response.json());
}

// GET /employees/state/trash — employees waiting in the Trash Bin.
export async function getTrashedEmployees(query = {}) {
  const response = await apiFetch(
    `${API_URL}/employees/state/trash?${listParams(query)}`,
  );
  if (!response.ok) throw await extractError(response);
  return unwrapList(await response.json());
}

// GET /employees/:id/historical — archived/trashed profile metadata, the
// former plantilla item's current occupancy, and the historical comparison.
export async function getEmployeeHistoricalRecord(employeeId) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/historical`);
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
// The server re-verifies the Security Passcode before deleting anything, so the
// confirmed passcode travels with the request.
export async function purgeEmployee(employeeId, passcode) {
  const response = await apiFetch(`${API_URL}/employees/${employeeId}/permanent`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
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

// POST /employees/state/trash/purge-selected — permanently delete selected
// trashed records and their related data in one transaction. IRREVERSIBLE.
// The server re-verifies the Security Passcode before deleting anything.
export async function purgeTrashSelected(ids, passcode) {
  const response = await apiFetch(`${API_URL}/employees/state/trash/purge-selected`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, passcode }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /employees/state/trash — bulk move selected active OR archived
// employees to the Trash Bin. Response: { message, trashed, ids }
export async function trashEmployeesBulk(ids) {
  const response = await apiFetch(`${API_URL}/employees/state/trash`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// User-facing move-to-trash error text: a 5xx is a raw server error the UI
// must not surface, so swap in a readable fallback.
export function friendlyTrashError(err) {
  if (!err || err.status >= 500 || !err.message) {
    return "The record could not be moved to the Trash Bin because of an unexpected server error. Please try again.";
  }
  return err.message;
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
// The server re-verifies the Security Passcode before deleting anything.
export async function purgeTrash(scope, passcode) {
  const response = await apiFetch(`${API_URL}/employees/state/trash/purge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...scope, passcode }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}
