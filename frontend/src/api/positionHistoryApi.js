import { apiFetch } from "../utils/logger";
import API_URL from "./apiBase.js";

// Position Title History API.
//
// Both endpoints read the same server-side matcher (backend/controllers/
// positionHistoryController.js): the listing returns the summary cards plus
// one row per plantilla item, the detail returns one item with its holders.
// Filtering happens on the server so the counts and the rows always agree.

async function extractError(response) {
  const data = await response.json().catch(() => ({}));
  const error = new Error(
    data.error || data.message || `Server error: ${response.status}`,
  );
  error.fields = data.fields || null;
  error.status = response.status;
  return error;
}

const FILTER_KEYS = [
  "search",
  "title",
  "item",
  "employee",
  "operatingUnit",
  "employmentStatus",
  "occupancy",
];

// GET /positions/history?title=&item=&employee=&operatingUnit=&employmentStatus=&occupancy=
// Response: { summary, filters, positions, matching }
export async function getPositionHistory(filters = {}) {
  const search = new URLSearchParams();

  for (const key of FILTER_KEYS) {
    const value = filters[key];
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (!text) continue;
    search.set(key, text);
  }

  const query = search.toString();
  const response = await apiFetch(
    `${API_URL}/positions/history${query ? `?${query}` : ""}`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// GET /positions/history/:plantillaId
// Response: { position, holders, counts, notes, matching }
export async function getPositionHistoryDetail(plantillaId) {
  const response = await apiFetch(
    `${API_URL}/positions/history/${encodeURIComponent(plantillaId)}`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Manually maintained PREVIOUS holders. These endpoints never touch employee
// records or the automatically detected current holder.
function manualHolderUrl(plantillaId, manualId) {
  const base = `${API_URL}/positions/history/${encodeURIComponent(plantillaId)}/manual-holders`;
  return manualId === undefined
    ? base
    : `${base}/${encodeURIComponent(manualId)}`;
}

function writeOptions(method, payload) {
  return {
    credentials: "include",
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

export async function createManualHolder(plantillaId, payload) {
  const response = await apiFetch(
    manualHolderUrl(plantillaId),
    writeOptions("POST", payload),
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function updateManualHolder(plantillaId, manualId, payload) {
  const response = await apiFetch(
    manualHolderUrl(plantillaId, manualId),
    writeOptions("PUT", payload),
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function deleteManualHolder(plantillaId, manualId) {
  const response = await apiFetch(manualHolderUrl(plantillaId, manualId), {
    credentials: "include",
    method: "DELETE",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Direct edit of an existing plantilla record. This is the only write path in
// this module that changes plantilla_information; holder writes above never do.
export async function getPositionForEdit(plantillaId) {
  const response = await apiFetch(
    `${API_URL}/positions/${encodeURIComponent(plantillaId)}/edit`,
    { credentials: "include" },
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

<<<<<<< HEAD
export async function updatePosition(plantillaId, payload) {
  const response = await apiFetch(
    `${API_URL}/positions/${encodeURIComponent(plantillaId)}`,
    writeOptions("PUT", payload),
=======
// Options for the create form. A new plantilla item has no id yet, so the
// /positions/:plantillaId/edit endpoint cannot supply them.
// GET /positions/options -> { options }
export async function getPositionCreateOptions() {
  const response = await apiFetch(`${API_URL}/positions/options`, {
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Admin-only: creates a new plantilla item. POST /positions -> { message, position }
// The application lock passcode always travels with the request: the server
// re-verifies it against the stored hash before writing anything.
export async function createPosition(payload, passcode) {
  const response = await apiFetch(
    `${API_URL}/positions`,
    writeOptions("POST", { ...payload, passcode }),
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function updatePosition(plantillaId, payload, passcode) {
  const response = await apiFetch(
    `${API_URL}/positions/${encodeURIComponent(plantillaId)}`,
    writeOptions("PUT", { ...payload, passcode }),
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Admin-only: permanently removes a plantilla item that nothing references yet.
// DELETE /positions/:plantillaId -> { message } | 409 { error, references }
export async function deletePosition(plantillaId, passcode) {
  const response = await apiFetch(
    `${API_URL}/positions/${encodeURIComponent(plantillaId)}`,
    writeOptions("DELETE", { passcode }),
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  );
  if (!response.ok) throw await extractError(response);
  return response.json();
}
