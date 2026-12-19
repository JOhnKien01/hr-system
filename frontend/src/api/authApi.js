import { setActor, getActorEmail } from "./historyApi.js";
import { fetchWithTimeout } from "../utils/fetchWithTimeout.js";
import { purgeUserDrafts } from "../utils/drafts.js";
import API_URL from "./apiBase.js";

// ── Real authentication — the httpOnly session cookie issued by the backend
// IS the login state. Nothing else (no mock tokens) is stored or checked.
// Every call must include credentials so the browser sends that cookie across
// the Vite(5173) → Express(5000) origin boundary; the backend CORS already
// allows it.

const LOGIN_URL = `${API_URL}/auth/login`;
const LOGOUT_URL = `${API_URL}/auth/logout`;
const ME_URL = `${API_URL}/auth/me`;
const REGISTER_URL = `${API_URL}/auth/register`;
const RESEND_URL = `${API_URL}/auth/resend-verification`;
const FORGOT_URL = `${API_URL}/auth/forgot-password`;
const RESET_URL = `${API_URL}/auth/reset-password`;
const VERIFY_PASSWORD_URL = `${API_URL}/auth/verify-password`;
const GOOGLE_STATUS_URL = `${API_URL}/auth/google/status`;

// Listeners (ThemeContext) reload per-account preferences when the signed-in
// account changes. Login/logout are client-side, so the app does not remount.
function notifyAuthChanged() {
  try {
    window.dispatchEvent(new Event("hris:auth-changed"));
  } catch {
    /* no window (tests/SSR) — nothing to notify */
  }
}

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
  err.status = response.status;
  return err;
}

export async function verifyEmail({ email, code }) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await fetchWithTimeout(`${API_URL}/auth/verify-email`, jsonOptions({ email: email.trim().toLowerCase(), code }));
  if (!response.ok) throw await readError(response, "Verification failed.");
  return response.json();
}

export async function login({ email, password, rememberMe = false, takeOver = false }) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const payload = { email: email.trim().toLowerCase(), password, rememberMe: Boolean(rememberMe) };
  // Only sent when the user explicitly chose to sign the other device out, so
  // a normal sign-in keeps the single-session rule intact.
  if (takeOver) payload.takeOver = true;
  const response = await fetchWithTimeout(LOGIN_URL, jsonOptions(payload));
  if (response.status === 403) {
    // Keep the server's code (EMAIL_NOT_VERIFIED / ACCOUNT_DISABLED) so the
    // page can offer the resend + verification screen.
    const err = await readError(response, "Your account needs attention before you can sign in to finish.");
    if (!err.code) err.code = "account_pending";
    throw err;
  }
  if (!response.ok) {
    throw await readError(response, "Incorrect email address or password.");
  }
  const data = await response.json();
  // Remember who is signed in for UI attribution. The login event itself is
  // recorded by the server (POST /auth/login), which is the only side that
  // knows the session was created.
  setActor(data.user?.email || email.trim().toLowerCase());
  notifyAuthChanged();
  // A fresh sign-in must not inherit the previous session's list/search
  // filters, which are cached in sessionStorage for back-navigation.
  try {
    sessionStorage.removeItem("employees:listUrl");
    sessionStorage.removeItem("positionHistory:listUrl");
    sessionStorage.removeItem("hris_filter_cache_cleared");
  } catch {
    /* storage unavailable — filters simply won't be restored */
  }
  return data.user;
}

export async function logout() {
  // Capture the actor's email up front so drafts can still be purged after
  // the actor is cleared (purge keys off the email, not the live actor).
  const actorEmail = getActorEmail();
  // Clear the actor IMMEDIATELY so the UI/routes reflect a signed-out state
  // even if the network or IndexedDB cleanup below hangs.
  setActor(null);
  // Purge that account's local drafts so a sign-out also wipes what this
  // user had typed on this device — no draft of one user can ever be
  // proposed to the next one.
  try {
    if (actorEmail) {
      await Promise.race([
        purgeUserDrafts(actorEmail),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
  } catch {
    /* drafts are convenience-only; a purge failure can never block logout */
  }
  try {
    await fetchWithTimeout(LOGOUT_URL, { method: "POST", credentials: "include" });
  } catch {
    /* backend down — the local actor is already cleared */
  }
  // Reload preferences only after the server session is gone, so the provider
  // does not fetch the previous account's values again.
  notifyAuthChanged();
  // The server session is gone; a cached /me answer must never outlive it.
  meCache = { user: null, at: 0 };
  // Drop the temporarily cached list/search filters too, so the next sign-in
  // does not reopen the previous session's filtered view.
  try {
    sessionStorage.removeItem("employees:listUrl");
    sessionStorage.removeItem("positionHistory:listUrl");
    sessionStorage.removeItem("hris_filter_cache_cleared");
  } catch {
    /* storage unavailable */
  }
  // Drop the cached account profile too, so a shared desktop never shows the
  // previous user's name/avatar after sign-out (audit #47).
  try { localStorage.removeItem("hris_account_profile"); } catch { /* ignore */ }
}

// Distinguishes "definitively not signed in" (null, e.g. 401) from "can't
// tell" (throw, e.g. the backend is down / the network is gone) — a transport
// failure must never read as a logout, or the guards would bounce every user
// back to the login page during any backend outage.
//
// Positive answers are cached for a few seconds so the login → dashboard
// transition and route-guard mounts don't each re-ask /me (the guards run one
// after another within the same page load). Only 200 answers are cached: a
// 401 or a transport failure must always re-check. logout() clears it.
const ME_CACHE_MS = 10 * 1000;
let meCache = { user: null, at: 0 };

export async function getMe() {
  if (!API_URL) return null;
  if (meCache.user && Date.now() - meCache.at < ME_CACHE_MS) return meCache.user;
  const response = await fetchWithTimeout(ME_URL, { credentials: "include" });
  if (!response.ok) {
    if (response.status === 401) {
      try { localStorage.removeItem("hris_account_profile"); } catch { /* ignore */ }
      try {
        sessionStorage.removeItem("employees:listUrl");
        sessionStorage.removeItem("positionHistory:listUrl");
        sessionStorage.removeItem("hris_filter_cache_cleared");
      } catch { /* ignore */ }
    }
    return null;
  }
  const user = await response.json();
  meCache = { user, at: Date.now() };
  return user;
}

// Re-checks the signed-in account's password before a sensitive change (the
// details of a document that will be exported). The session cookie says who
// is asking; this proves it is really them.
export async function verifyPassword(password) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await fetchWithTimeout(VERIFY_PASSWORD_URL, jsonOptions({ password }));
  if (!response.ok) throw await readError(response, "Incorrect password.");
  return response.json();
}

export async function registerAccount({ firstName, lastName, email, password, confirmPassword }) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await fetchWithTimeout(REGISTER_URL, jsonOptions({ firstName, lastName, email, password, confirmPassword }));
  const data = await response.json().catch(() => ({}));
  // 503 means the account WAS created but the verification email could not be
  // sent. That is not a failed registration: the caller sends the user to the
  // confirmation screen where the code can be resent.
  if (response.status === 503 && data.emailSent === false) {
    return { ...data, emailSent: false, pending: true };
  }
  if (!response.ok) {
    const err = new Error(data.error || data.message || "Registration failed. Please try again.");
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function resendVerification(email) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await fetchWithTimeout(RESEND_URL, jsonOptions({ email }));
  if (!response.ok) throw await readError(response, "Could not resend the verification email.");
  return response.json();
}

export async function forgotPassword(email) {
  if (!API_URL) throw new Error("API URL is not configured.");
  // Tell the backend which frontend origin the request came from, so the
  // reset link can point at the address THIS device can reach. The backend
  // only honours it when that origin is on its configured allow-list.
  const appOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const response = await fetchWithTimeout(
    FORGOT_URL,
    jsonOptions({ email: email.trim().toLowerCase(), appOrigin })
  );
  if (!response.ok) throw await readError(response, "Could not request a reset email.");
  return response.json(); // { message, emailSent }
}

export async function resetPassword({ token, password, confirmPassword }) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await fetchWithTimeout(RESET_URL, jsonOptions({ token, password, confirmPassword }));
  if (!response.ok) throw await readError(response, "Could not reset your password.");
  return response.json();
}

export async function getGoogleAuthStatus() {
  if (!API_URL) return { enabled: false };
  try {
    const response = await fetchWithTimeout(GOOGLE_STATUS_URL, { credentials: "include" });
    if (!response.ok) return { enabled: false };
    return response.json();
  } catch {
    return { enabled: false };
  }
}

function toAbsoluteApiUrl(pathOrUrl) {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (typeof window !== "undefined" && window.location?.origin && window.location.origin !== "null") {
    return new URL(pathOrUrl, window.location.origin).toString();
  }
  // Packaged Electron may load from file://; fall back to local backend in dev-like local setups.
  return new URL(pathOrUrl, "http://localhost:5173").toString();
}

export function getGoogleAuthRedirectUri() {
  // Backend callback URI must be registered in Google Cloud and allowed by backend config.
  // Default to the backend API origin callback path in the current environment.
  const envUri = (import.meta.env?.VITE_GOOGLE_REDIRECT_URI || "").trim();
  if (envUri) return envUri;
  const base = (import.meta.env?.VITE_API_URL || "").trim().replace(/\/+$/, "");
  if (base && /^https?:\/\//i.test(base)) return `${base}/auth/google/callback`;
  if (typeof window !== "undefined") {
    // Works with Vite proxy (/api -> backend) and direct backend usage in dev.
    return toAbsoluteApiUrl(`${API_URL}/auth/google/callback`);
  }
  return "";
}

export async function startGoogleAuth({ mode = "login", returnTo = "", takeOver = false } = {}) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const redirectUri = getGoogleAuthRedirectUri();
  const params = new URLSearchParams({ mode, redirect_uri: redirectUri });
  if (returnTo) params.set("return_to", returnTo);
  // The callback records it in the OAuth state so the session can be revoked
  // for this account only after Google re-verifies who is signing in.
  if (takeOver) params.set("take_over", "1");
  const relativeUrl = `${API_URL}/auth/google?${params.toString()}`;
  if (typeof window !== "undefined" && window.desktopAPI?.openGoogleAuth) {
    await window.desktopAPI.openGoogleAuth(toAbsoluteApiUrl(relativeUrl));
    return;
  }
  window.location.assign(relativeUrl);
}
