import { apiFetch } from "../utils/logger";

// Login-email-change API — SEPARATE from the ordinary profile API on purpose.
// The login email is an authentication identity, not a profile field, so it
// must never travel through POST /account/update-profile (see accountApi.js,
// which strips `email` from that payload).
//
//   POST  {API_URL}/account/request-email-change
//     body  : { newEmail }
//     reply : 202 { status: "pending_verification", message?, pendingEmail? }
//     401   : session expired / not permitted
//     409   : the address is already in use by another account
//     404   : endpoint not implemented yet
//
// Nothing here mutates the signed-in identity. A change becomes the login email
// only after the backend verifies the new address and the user confirms the
// change (via the emailed link the backend sends). The full contract and the
// backend behaviour still required are documented in
// docs/login-email-change-contract.md.
const API_URL = import.meta.env.VITE_API_URL?.trim();

const REQUEST_EMAIL_CHANGE_URL = `${API_URL}/account/request-email-change`;

function authHeaders() {
  // Session cookie is the credential now; no client-side token.
  return {};
}

// Backend not deployed yet (404/501) or unreachable.
function isBackendUnavailable(response, error) {
  if (error) return true;
  return response.status === 404 || response.status === 501;
}

/**
 * Ask the backend to start a login-email change. Resolves with the backend's
 * pending-verification acknowledgement; it does NOT return a new account email,
 * because the address is not the login email until it has been verified.
 *
 * Rejects with an Error carrying a `code`:
 *   missing_endpoint — no API configured, or the route is not implemented yet
 *   auth_error       — 401, session expired / not permitted
 *   conflict         — 409, address already registered
 *   api_error        — any other non-OK response
 */
export async function requestLoginEmailChange({ newEmail }) {
  if (!API_URL) {
    const err = new Error("Login email change endpoint is not configured.");
    err.code = "missing_endpoint";
    throw err;
  }

  let response;
  try {
    response = await apiFetch(REQUEST_EMAIL_CHANGE_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ newEmail }),
    });
  } catch (err) {
    const unavailable = new Error("Couldn't reach the server to request the change.");
    unavailable.code = "missing_endpoint";
    unavailable.cause = err;
    throw unavailable;
  }

  if (response.ok) {
    const data = await response.json().catch(() => ({}));
    return {
      status: data.status || "pending_verification",
      message: data.message || "",
      pendingEmail: data.pendingEmail || data.pending_email || "",
    };
  }

  if (response.status === 401) {
    const data = await response.json().catch(() => ({}));
    const err = new Error(data.error || data.message || "Your session has expired. Please sign in again.");
    err.code = "auth_error";
    throw err;
  }

  if (isBackendUnavailable(response, null)) {
    const err = new Error("Login email change is not implemented yet.");
    err.code = "missing_endpoint";
    throw err;
  }

  const data = await response.json().catch(() => ({}));
  const err = new Error(data.error || data.message || `Couldn't request the email change (${response.status}).`);
  err.code = response.status === 409 ? "conflict" : "api_error";
  err.status = response.status;
  throw err;
}
