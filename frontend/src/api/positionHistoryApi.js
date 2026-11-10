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
  error.status = response.status;
  return error;
}

const FILTER_KEYS = [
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
