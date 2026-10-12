import { apiFetch } from "../utils/logger";

const API_URL = import.meta.env.VITE_API_URL?.trim();

// Account Settings API — prepared for the future backend endpoints:
//   GET  /api/auth/me                 -> current account profile
//   POST /api/account/update-profile  -> { currentPassword, ...fields } -> saved profile
// The server must verify currentPassword before saving. Until those endpoints
// exist, the page falls back to a local profile cache so the full UI flow
// (read-only -> edit -> password confirm -> save) remains usable. The local
// fallback is NOT real security — password verification only happens server-side.
const ME_URL = `${API_URL}/auth/me`;
const UPDATE_URL = `${API_URL}/account/update-profile`;
const LOCAL_PROFILE_KEY = "hris_account_profile";

const DEFAULT_PROFILE = {
  firstName: "",
  middleName: "",
  lastName: "",
  email: "",
  phone: "",
  position: "",
  office: "",
};

function authHeaders() {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Accepts either camelCase or snake_case payloads from the future endpoint.
function normalizeAccount(raw) {
  const source = raw || {};
  return {
    firstName: source.firstName ?? source.first_name ?? "",
    middleName: source.middleName ?? source.middle_name ?? "",
    lastName: source.lastName ?? source.last_name ?? "",
    email: source.email ?? "",
    phone: source.phone ?? source.contactNumber ?? source.contact_number ?? "",
    position: source.position ?? "",
    office: source.office ?? source.officeUnit ?? source.office_unit ?? "",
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

function writeLocalProfile(profile) {
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* storage unavailable — profile stays in memory only */
  }
}

// Backend not deployed yet (404/501) or unreachable.
function isBackendUnavailable(response, error) {
  if (error) return true;
  return response.status === 404 || response.status === 501;
}

export async function getAccount() {
  if (API_URL) {
    try {
      const response = await apiFetch(ME_URL, { headers: authHeaders() });
      if (response.ok) {
        const account = normalizeAccount(await response.json());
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
  return readLocalProfile() || { ...DEFAULT_PROFILE };
}

export async function updateAccount(payload) {
  const profile = normalizeAccount(payload);
  const body = {
    currentPassword: payload.currentPassword,
    firstName: profile.firstName,
    middleName: profile.middleName,
    lastName: profile.lastName,
    email: profile.email,
    phone: profile.phone,
    position: profile.position,
    office: profile.office,
  };

  if (API_URL) {
    try {
      const response = await apiFetch(UPDATE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        const saved = normalizeAccount(await response.json());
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
  // be verified here — never persisted, never logged.
  const saved = { ...profile };
  writeLocalProfile(saved);
  return saved;
}
