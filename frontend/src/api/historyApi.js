import { apiFetch } from "../utils/logger.js";
import API_URL from "./apiBase.js";

// ── Actor identity ───────────────────────────────────────────────────────────
// There is no real session yet (login is mock), so the logged-in email is kept
// in localStorage and sent as X-Actor on every mutating request. When real
// auth lands, replace getActor() with the session user's name/email.

const ACTOR_KEY = "hris_actor_email";

export function setActor(email) {
  try {
    if (email) localStorage.setItem(ACTOR_KEY, email);
    else localStorage.removeItem(ACTOR_KEY);
  } catch {
    /* storage unavailable — actor stays anonymous */
  }
}

// The sign-in email, or "" when nobody has signed in on this device.
export function getActorEmail() {
  try {
    return localStorage.getItem(ACTOR_KEY) || "";
  } catch {
    return "";
  }
}

export function getActor() {
  return getActorEmail() || "System";
}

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

// GET /activity-logs — merged audit_log + system_log events for the History
// page. Response: { events: [...] } sorted newest-first.
export async function getActivityLogs() {
  const response = await apiFetch(`${API_URL}/activity-logs`, {
    headers: { "X-Actor": getActor() },
  });
  if (!response.ok) throw await extractError(response);
  const data = await response.json();
  return data.events || [];
}

// POST /system-logs — record a client-side event (login, export, etc.).
// Fire-and-forget by design: history recording must never block the UI.
export async function recordSystemLog(action, description = "") {
  try {
    await apiFetch(`${API_URL}/system-logs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Actor": getActor(),
      },
      body: JSON.stringify({ action, description }),
    });
  } catch {
    /* logging must never break the caller */
  }
}

// ── HISTORY CLEANUP ───────────────────────────────────────────────────────

// POST /activity-logs/preview — preview how many history logs a cleanup
// scope would remove. Response: { count, summary, samples: [...] }
export async function previewHistoryCleanup(scope) {
  const response = await apiFetch(`${API_URL}/activity-logs/preview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Actor": getActor(),
    },
    body: JSON.stringify(scope),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}

// POST /activity-logs/purge — permanently delete history logs matching scope.
// Scope: { scope: "all" } | { scope: "older_than", days: N } | { scope: "before", before: "YYYY-MM-DD" }
export async function purgeHistory(scope, passcode) {
  const response = await apiFetch(`${API_URL}/activity-logs/purge`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Actor": getActor(),
    },
    // The server re-verifies the Security Passcode before deleting anything.
    body: JSON.stringify({ ...scope, passcode }),
  });
  if (!response.ok) throw await extractError(response);
  return response.json();
}
