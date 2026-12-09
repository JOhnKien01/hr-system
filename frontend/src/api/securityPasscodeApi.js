import { apiFetch } from "../utils/logger";
import API_URL from "./apiBase.js";

// Security Passcode API — the passcode hash lives on the user's database row.
// The plaintext passcode is only ever sent to these endpoints, never stored in
// the browser.

async function extractError(response) {
  const data = await response.json().catch(() => ({}));
  const err = new Error(data.error || data.message || `Server error: ${response.status}`);
  err.status = response.status;
  err.field = data.field || null;
  err.data = data;
  return err;
}

export async function getSecurityPasscodeState() {
  const response = await apiFetch(`${API_URL}/account/security-passcode`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function registerSecurityPasscode(passcode, type = "alphanumeric") {
  const response = await apiFetch(`${API_URL}/account/security-passcode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode, type }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Resolves to { ok, message } — a wrong passcode is an expected answer, not an
// exception. Transport/server failures throw so callers can show the reason.
// A locked account resolves with { ok: false, locked: true, lockedUntil }
// so the unlock screen can show the server's countdown.
export async function verifySecurityPasscode(passcode) {
  const response = await apiFetch(`${API_URL}/account/security-passcode/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });

  if (response.ok) return { ok: true, ...(await response.json().catch(() => ({}))) };

  const error = await extractError(response);
  const attemptFields = {
    failedAttempts: Number(error.data?.failedAttempts) || 0,
    remainingAttempts: Number.isFinite(Number(error.data?.remainingAttempts))
      ? Number(error.data.remainingAttempts)
      : null,
    lockLevel: Number(error.data?.lockLevel) || 0,
    lockoutDurationSeconds: Number(error.data?.lockoutDurationSeconds) || 0,
  };
  if (response.status === 423) {
    return {
      ok: false,
      locked: true,
      message: error.message,
      lockedUntil: error.data?.lockedUntil || null,
      remainingSeconds: Number(error.data?.remainingSeconds) || 0,
      ...attemptFields,
    };
  }
  // A 429 is a request-volume cap, never a wrong passcode. Return it without
  // attempt fields so the client does not overwrite the server's real counter
  // or mistake it for a lockout.
  if (response.status === 429) {
    return { ok: false, rateLimited: true, message: error.message };
  }
  if (response.status === 401 || response.status === 409) {
    return { ok: false, message: error.message, ...attemptFields };
  }
  throw error;
}

export async function changeSecurityPasscode({ currentPasscode, newPasscode, type }) {
  const response = await apiFetch(`${API_URL}/account/security-passcode`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPasscode, newPasscode, type }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// Recovering a forgotten passcode: the signed-in user proves identity with the
// account password, then the passcode hash is replaced. No email link — the
// session already exists.
export async function resetSecurityPasscode({ password, newPasscode, type }) {
  const response = await apiFetch(`${API_URL}/account/security-passcode/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, newPasscode, type }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function updateSecurityPasscodeType(type) {
  const response = await apiFetch(`${API_URL}/account/security-passcode/type`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type }),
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
