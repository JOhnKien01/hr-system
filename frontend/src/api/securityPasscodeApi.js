import { apiFetch } from "../utils/logger";

const API_URL = import.meta.env.VITE_API_URL?.trim() || "/api";

// Security Passcode API — the passcode hash lives on the user's database row.
// The plaintext passcode is only ever sent to these endpoints, never stored in
// the browser.

async function extractError(response) {
  const data = await response.json().catch(() => ({}));
  const err = new Error(data.error || data.message || `Server error: ${response.status}`);
  err.status = response.status;
  err.field = data.field || null;
  return err;
}

export async function getSecurityPasscodeState() {
  const response = await apiFetch(`${API_URL}/account/security-passcode`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function registerSecurityPasscode(passcode) {
  const response = await apiFetch(`${API_URL}/account/security-passcode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Resolves to { ok, message } — a wrong passcode is an expected answer, not an
// exception. Transport/server failures throw so callers can show the reason.
export async function verifySecurityPasscode(passcode) {
  const response = await apiFetch(`${API_URL}/account/security-passcode/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });

  if (response.ok) return { ok: true };

  const error = await extractError(response);
  if (response.status === 401 || response.status === 409) {
    return { ok: false, message: error.message };
  }
  throw error;
}

export async function changeSecurityPasscode({ currentPasscode, newPasscode }) {
  const response = await apiFetch(`${API_URL}/account/security-passcode`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPasscode, newPasscode }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function updateSecurityLockSettings({ automaticLockEnabled, automaticLockMinutes }) {
  const response = await apiFetch(`${API_URL}/account/security-settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ automaticLockEnabled, automaticLockMinutes }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}
