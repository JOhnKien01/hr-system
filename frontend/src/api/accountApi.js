import { apiFetch } from "../utils/logger";
import { fetchWithTimeout } from "../utils/fetchWithTimeout";
import { getActorEmail } from "./historyApi";
import API_URL from "./apiBase.js";

// Account Settings API â€” prepared for the future backend endpoints:
//   GET  /api/auth/me                 -> current account profile
//   POST /api/account/update-profile  -> { currentPassword, ...fields } -> saved profile
// The server must verify currentPassword before saving. Until those endpoints
// exist, the page falls back to a local profile cache so the full UI flow
// (read-only -> edit -> password confirm -> save) remains usable. The local
// fallback is NOT real security â€” password verification only happens server-side.
const ME_URL = `${API_URL}/auth/me`;
const UPDATE_URL = `${API_URL}/account/update-profile`;
const CHANGE_PASSWORD_URL = `${API_URL}/account/change-password`;
const REQUEST_PASSWORD_OTP_URL = `${API_URL}/account/request-password-otp`;
const VERIFY_PASSWORD_OTP_URL = `${API_URL}/account/verify-password-otp`;
const LOCAL_PROFILE_KEY = "hris_account_profile";

const DEFAULT_PROFILE = {
  firstName: "",
  middleName: "",
  lastName: "",
  userName: "",
  email: "",
  phone: "",
  position: "",
  office: "",
};

function authHeaders() {
  // Session cookie is the credential now; keep the hook so header-based auth
  // can return later without touching call sites.
  return {};
}

// Accepts either camelCase or snake_case payloads from the future endpoint.
// The live /auth/me endpoint returns { id, email, name, picture, role } -
// those are mapped here too, so the header can show the real name, role and
// photo instead of a placeholder.
function hasOwn(source, key) {
  return Object.prototype.hasOwnProperty.call(source, key);
}

function pickNameField(source, camelKey, snakeKey, fallback = "") {
  if (hasOwn(source, camelKey)) return source[camelKey] ?? "";
  if (hasOwn(source, snakeKey)) return source[snakeKey] ?? "";
  return fallback;
}

function normalizeAccount(raw) {
  const source = raw || {};
  const fullName = source.fullName ?? source.name ?? "";
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  return {
    firstName: pickNameField(source, "firstName", "first_name", parts[0] ?? ""),
    middleName: pickNameField(source, "middleName", "middle_name", parts.length > 2 ? parts.slice(1, -1).join(" ") : ""),
    lastName: pickNameField(source, "lastName", "last_name", parts.length > 1 ? parts[parts.length - 1] : ""),
    userName: pickNameField(source, "userName", "username", ""),
    fullName: String(fullName).trim(),
    email: source.email ?? "",
    phone: source.phone ?? source.contactNumber ?? source.contact_number ?? "",
    position: source.position ?? "",
    role: source.role ?? "",
    hasPassword: source.hasPassword ?? source.has_password ?? false,
    picture: source.picture ?? source.photoUrl ?? source.photo_url ?? "",
    customPictureUrl: source.customPictureUrl ?? source.custom_picture_url ?? "",
    googlePictureUrl: source.googlePictureUrl ?? source.google_picture_url ?? "",
    linkedProviders: Array.isArray(source.linkedProviders) ? source.linkedProviders : (source.linked_providers || []),
    office: source.office ?? source.officeUnit ?? source.office_unit ?? "",
    permissions: source.permissions ?? source.effectivePermissions ?? source.effective_permissions ?? null,
  };
}

function readLocalProfile() {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    return raw ? normalizeAccount(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

// Synchronous read of the last successfully loaded account, so the UI can paint
// the real name/role/avatar while /auth/me is re-checked. Cleared on logout.
export function readCachedAccount() {
  return readLocalProfile();
}

function writeLocalProfile(profile) {
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* storage unavailable â€” profile stays in memory only */
  }
}

// Backend not deployed yet (404/501) or unreachable.
function isBackendUnavailable(response, error) {
  if (error) return true;
  return response.status === 404 || response.status === 501;
}

// The account email IS the sign-in email â€” one identity, so Account Settings
// can never drift from the actor recorded in the audit trail. Only overrides
// when someone has actually signed in; otherwise the stored value stands.
function withActorEmail(account) {
  const email = getActorEmail();
  return email ? { ...account, email } : account;
}

// Session-verified account. The httpOnly cookie is the credential â€” no token
// header needed or trusted.
// Preferences (theme etc.) - persisted per-user in the database.
export async function getPreferences() {
  if (!API_URL) return null;
  try {
    const response = await apiFetch(`${API_URL}/account/preferences`, { credentials: "include" });
    if (response.ok) {
      const data = await response.json();
      return data.preferences ?? null;
    }
  } catch {
    /* fall through */
  }
  return null;
}

export async function updatePreferences(preferences) {
  if (!API_URL) return null;
  try {
    const response = await apiFetch(`${API_URL}/account/preferences`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences }),
    });
    if (response.ok) {
      const data = await response.json();
      return data.preferences ?? preferences;
    }
  } catch {
    /* fall through */
  }
  return null;
}
export async function getAccount() {
  if (API_URL) {
    try {
      // Bounded: after a network change a hung socket must not block the
      // profile forever — the caller retries, and the cached profile shows
      // in the meantime.
      const response = await fetchWithTimeout(ME_URL, { credentials: "include" });
      if (response.ok) {
        const account = withActorEmail(normalizeAccount(await response.json()));
        writeLocalProfile(account);
        return account;
      }
      if (!isBackendUnavailable(response, null)) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || data.message || `Couldn't load account (${response.status}).`);
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Couldn't load")) throw err;
    }
  }
  return withActorEmail(readLocalProfile() || { ...DEFAULT_PROFILE });
}

export async function updateAccount(payload) {
  const profile = normalizeAccount(payload);
  // The login email is deliberately NOT part of this payload: it is an
  // authentication identity, changed only through loginEmailApi with backend
  // verification. The ordinary profile API must never move it.
  const body = {
    currentPassword: payload.currentPassword,
    firstName: profile.firstName,
    middleName: profile.middleName,
    lastName: profile.lastName,
    userName: profile.userName,
    phone: profile.phone,
    position: profile.position,
    office: profile.office,
  };

  if (API_URL) {
    try {
      const response = await apiFetch(UPDATE_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        const saved = withActorEmail(normalizeAccount(await response.json()));
        writeLocalProfile(saved);
        return saved;
      }
      if (!isBackendUnavailable(response, null)) {
        const data = await response.json().catch(() => ({}));
        const err = new Error(data.error || data.message || `Couldn't save account (${response.status}).`);
        err.status = response.status;
        throw err;
      }
    } catch (err) {
      if (err instanceof Error && err.status) throw err;
    }
  }

  // Local fallback: password was captured for the future endpoint but cannot
  // be verified here â€” never persisted, never logged. The login email is
  // re-derived from the sign-in identity so the cache can never move it.
  const saved = withActorEmail({ ...profile });
  writeLocalProfile(saved);
  return saved;
}

// Step 1: the server re-checks currentPassword and mails a code to the user's
// own verified address. No email is accepted from the browser.
export async function requestPasswordChangeOtp({ currentPassword }) {
  if (!API_URL) {
    const err = new Error("Password change endpoint is not configured.");
    err.code = "missing_endpoint";
    throw err;
  }
  try {
    const response = await apiFetch(REQUEST_PASSWORD_OTP_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ currentPassword }),
    });
    if (response.ok) return response.json();
    const data = await response.json().catch(() => ({}));
    const err = new Error(data.error || data.message || "Could not send the verification code.");
    err.code = response.status === 401 ? "auth_error" : "api_error";
    err.status = response.status;
    throw err;
  } catch (err) {
    if (err instanceof Error && err.code) throw err;
    throw err;
  }
}

// Gate the password form on a real server-side check. The backend consumes the
// code here and returns a short-lived, single-use authToken bound to the session;
// the final change-password call must present that token.
export async function verifyPasswordChangeOtp({ otp }) {
  if (!API_URL) {
    const err = new Error("Password change endpoint is not configured.");
    err.code = "missing_endpoint";
    throw err;
  }
  const response = await apiFetch(VERIFY_PASSWORD_OTP_URL, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ otp }),
  });
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  const err = new Error(data.error || data.message || "Could not verify the code.");
  err.code = response.status === 401 ? "auth_error" : "api_error";
  err.status = response.status;
  throw err;
}

// Final step: the server re-checks the current password and requires the
// single-use authToken issued by a successful verify. Omitting it cannot change
// a password, even if the UI previously showed the password form.
export async function changePassword({ currentPassword, authToken, newPassword }) {
  if (!API_URL) {
    const err = new Error("Password change endpoint is not configured.");
    err.code = "missing_endpoint";
    throw err;
  }
  try {
    const response = await apiFetch(CHANGE_PASSWORD_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ currentPassword, authToken, newPassword }),
    });
    if (response.ok) {
      return response.json();
    }
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) {
      const err = new Error(data.error || data.message || "Current password is incorrect or session expired.");
      err.code = "auth_error";
      err.status = response.status;
      throw err;
    }
    const err = new Error(data.error || data.message || `Password change failed (${response.status}).`);
    err.code = "api_error";
    err.status = response.status;
    throw err;
  } catch (err) {
    if (err instanceof Error && err.code) throw err;
    throw err;
  }
}

export async function getLinkedProviders() {
  if (!API_URL) return { providers: [] };
  const response = await apiFetch(`${API_URL}/account/linked-providers`, { credentials: "include" });
  if (!response.ok) throw new Error("Could not load linked accounts.");
  return response.json();
}

export async function unlinkGoogleAccount(currentPassword) {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await apiFetch(`${API_URL}/account/unlink-google`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || data.message || "Could not unlink Google account.");
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function removeCustomProfilePicture() {
  if (!API_URL) throw new Error("API URL is not configured.");
  const response = await apiFetch(`${API_URL}/account/custom-picture/remove`, {
    method: "POST",
    credentials: "include",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || "Could not remove custom profile picture.");
  return data;
}

