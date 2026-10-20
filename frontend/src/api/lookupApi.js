import { apiFetch } from "../utils/logger";

// Falls back to the relative /api path so requests go through the Vite proxy
// (same origin as the page → session cookie rides along). An absolute
// localhost URL here is a bug: on a coworker's computer "localhost" is their
// machine, and the backend isn't there. Override with VITE_API_URL when the
// backend really is somewhere else.
const API_URL = import.meta.env.VITE_API_URL?.trim() || '/api';

async function extractError(response) {
  const errData = await response.json().catch(() => ({}));
  return errData.error || errData.message || `Server error: ${response.status}`;
}

// key: one of 'positions' | 'operatingUnits' | 'placesOfAssignment' |
//      'areaCodes' | 'areaTypes' | 'positionLevels' | 'employmentStatuses'

export async function createLookupEntry(key, data) {
  const response = await apiFetch(`${API_URL}/lookups/${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

export async function updateLookupEntry(key, id, data) {
  const response = await apiFetch(`${API_URL}/lookups/${key}/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

export async function deleteLookupEntry(key, id) {
  const response = await apiFetch(`${API_URL}/lookups/${key}/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}

// POST /lookups/:key/bulk — reuse-or-create entries; returns { id, name } pairs.
// Used by the service record importer to auto-create missing statuses.
export async function bulkCreateLookup(key, values) {
  const response = await apiFetch(`${API_URL}/lookups/${key}/bulk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values }),
  });
  if (!response.ok) throw new Error(await extractError(response));
  return response.json();
}