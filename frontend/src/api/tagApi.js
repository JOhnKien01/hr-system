// Shared personnel tags API client (Plantilla Employee + COS/JO).
// Mirrors backend/routes/tagRoutes.js. Errors carry a display-ready message,
// err.fields (validation map) and err.status like the other API modules.
import { apiFetch } from "../utils/logger.js";
import API_URL from "./apiBase.js";

async function extractError(response) {
  const errData = await response.json().catch(() => ({}));
  const message =
    errData.error ||
    errData.message ||
    `Server error: ${response.status}`;
  const err = new Error(message);
  err.fields = errData.fields || null;
  err.status = response.status;
  return err;
}

function jsonOptions(method, body) {
  return {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  };
}

// GET /tags — all tags, sorted by name.
export async function getTags() {
  const response = await apiFetch(`${API_URL}/tags`, { credentials: "include" });
  if (!response.ok) throw await extractError(response);
  const result = await response.json();
  return Array.isArray(result?.data) ? result.data : [];
}

// POST /tags — create a tag ({ name, color }).
export async function createTag({ name, color }) {
  const response = await apiFetch(`${API_URL}/tags`, jsonOptions("POST", { name, color }));
  if (!response.ok) throw await extractError(response);
  const result = await response.json();
  return result?.tag || null;
}

// PUT /tags/:id — rename and/or recolor a tag.
export async function updateTag(tagId, { name, color }) {
  const response = await apiFetch(
    `${API_URL}/tags/${encodeURIComponent(tagId)}`,
    jsonOptions("PUT", { name, color })
  );
  if (!response.ok) throw await extractError(response);
  const result = await response.json();
  return result?.tag || null;
}

// DELETE /tags/:id — deletes the tag and removes it from every record.
export async function deleteTag(tagId) {
  const response = await apiFetch(`${API_URL}/tags/${encodeURIComponent(tagId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) throw await extractError(response);
  return response.json().catch(() => ({}));
}

// POST /tags/:id/assign — apply a tag to one or more personnel records.
export async function assignTag(tagId, personnelIds) {
  const ids = (Array.isArray(personnelIds) ? personnelIds : [personnelIds])
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  const response = await apiFetch(
    `${API_URL}/tags/${encodeURIComponent(tagId)}/assign`,
    jsonOptions("POST", { personnel_ids: ids })
  );
  if (!response.ok) throw await extractError(response);
  return response.json().catch(() => ({}));
}

// DELETE /tags/:id/assign — remove a tag from one or more personnel records.
export async function unassignTag(tagId, personnelIds) {
  const ids = (Array.isArray(personnelIds) ? personnelIds : [personnelIds])
    .map(Number)
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  const response = await apiFetch(
    `${API_URL}/tags/${encodeURIComponent(tagId)}/assign`,
    jsonOptions("DELETE", { personnel_ids: ids })
  );
  if (!response.ok) throw await extractError(response);
  return response.json().catch(() => ({}));
}
