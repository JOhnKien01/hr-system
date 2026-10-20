import { apiFetch } from "../utils/logger";
import { setActor, recordSystemLog } from "./historyApi";

const API_URL = import.meta.env.VITE_API_URL?.trim();

// ── Real authentication — the httpOnly session cookie issued by the backend
// IS the login state. Nothing else (no mock tokens) is stored or checked.
// Every call must include credentials so the browser sends that cookie across
// the Vite(5173) → Express(5000) origin boundary; the backend CORS already
// allows it.

const LOGIN_URL = `${API_URL}/auth/login`;
const LOGOUT_URL = `${API_URL}/auth/logout`;
const ME_URL = `${API_URL}/auth/me`;
const REGISTER_URL = `${API_URL}/auth/register`;
const VERIFY_URL = `${API_URL}/auth/verify-email`;
const RESEND_URL = `${API_URL}/auth/resend-verification`;
const FORGOT_URL = `${API_URL}/auth/forgot-password`;
const RESET_URL = `${API_URL}/auth/reset-password`;

function jsonOptions(body, method = "POST") {
  return {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

async function readError(response, fallback) {
  const data = await response.json().catch(() => ({}));
  const err = new Error(data.error || data.message || fallback);
  err.code = data.code || null;
  return err;
}

export async function login({ email, password }) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await apiFetch(LOGIN_URL, jsonOptions({ email: email.trim().toLowerCase(), password }));
  if (response.status === 403) {
    const err = await readError(response, "Your account needs attention before you can sign in to finish.");
    err.code = "account_pending";
    throw err;
  }
  if (!response.ok) {
    throw await readError(response, "Incorrect email address or password.");
  }
  const data = await response.json();
  // Audit trail: remember who is signed in and record the login event so it
  // shows up on the History page. Fire-and-forget — never blocks navigation.
  setActor(data.user?.email || email.trim().toLowerCase());
  recordSystemLog("user logged in", "Signed in from this device.");
  return data.user;
}

export async function logout() {
  try {
    await apiFetch(LOGOUT_URL, { method: "POST", credentials: "include" });
  } catch {
    /* backend down — still drop the local actor so the UI signs out */
  }
  setActor(null);
}

export async function getMe() {
  if (!API_URL) return null;
  try {
    const response = await apiFetch(ME_URL, { credentials: "include" });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function registerAccount({ firstName, lastName, email, password, confirmPassword }) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await apiFetch(REGISTER_URL, jsonOptions({ firstName, lastName, email, password, confirmPassword }));
  if (!response.ok) throw await readError(response, "Registration failed. Please try again.");
  return response.json();
}

export async function resendVerification(email) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await apiFetch(RESEND_URL, jsonOptions({ email }));
  if (!response.ok) throw await readError(response, "Could not resend the verification email.");
  return response.json();
}

export async function forgotPassword(email) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await apiFetch(FORGOT_URL, jsonOptions({ email: email.trim().toLowerCase() }));
  if (!response.ok) throw await readError(response, "Could not request a reset email.");
  return response.json(); // { message, emailSent }
}

export async function resetPassword({ token, password, confirmPassword }) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await apiFetch(RESET_URL, jsonOptions({ token, password, confirmPassword }));
  if (!response.ok) throw await readError(response, "Could not reset your password.");
  return response.json();
}

// Full URL that starts the Google OAuth round-trip (browser navigation).
export function googleSignInUrl() {
  return API_URL?.replace(/\/$/, "").replace(/\/api$/, "") // strip /api suffix → server origin
    ? `${API_URL.replace(/\/api$/, "")}/api/auth/google`
    : "";
}
