import { apiFetch } from "../utils/logger";

const API_URL = import.meta.env.VITE_API_URL?.trim();

// Frontend authentication API contracts. The backend must implement:
//   POST /auth/login            { username, password } -> { token, user }
//   POST /auth/register         { username, firstName, middleName, lastName,
//                                 email, phone?, password } -> created user
//                                 (+ token if the backend issues one)
//   GET  /auth/me               -> { user } or the user object directly
//   POST /account/update-profile      { ...profileFields } -> saved profile
//   POST /account/change-password     { currentPassword, newPassword }
//                                     -> { message }
// User shape: { username, firstName, middleName, lastName, email, phone,
// position, office, role, status }. Error shape: { error, fields? }.
// The token is stored ONLY when the server returns one. Passwords are
// never stored and never logged. Nothing here invents a session.
const LOGIN_URL = `${API_URL}/auth/login`;
const REGISTER_URL = `${API_URL}/auth/register`;
const ME_URL = `${API_URL}/auth/me`;
const UPDATE_URL = `${API_URL}/account/update-profile`;
const CHANGE_PASSWORD_URL = `${API_URL}/account/change-password`;

const TOKEN_KEY = "token";

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function storeToken(token) {
  if (!token) return;
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage unavailable — session lasts for this page only */
  }
}

function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* already gone */
  }
}

function authHeaders() {
  const token = readToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Accepts camelCase or snake_case user payloads from the backend.
export function normalizeUser(raw) {
  const source = raw?.user ?? raw ?? {};
  return {
    username: source.username ?? "",
    firstName: source.firstName ?? source.first_name ?? "",
    middleName: source.middleName ?? source.middle_name ?? "",
    lastName: source.lastName ?? source.last_name ?? "",
    email: source.email ?? "",
    phone: source.phone ?? source.contactNumber ?? source.contact_number ?? "",
    position: source.position ?? "",
    office: source.office ?? source.officeUnit ?? source.office_unit ?? "",
    role: source.role ?? "",
    status: source.status ?? "",
  };
}

function unavailableError(action) {
  return new Error(`${action} is unavailable: authentication service is not configured.`);
}

async function request(url, { method = "GET", body, auth = true } = {}) {
  if (!API_URL) throw unavailableError("Authentication");
  let response;
  try {
    response = await apiFetch(url, {
      method,
      credentials: "include",
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(auth ? authHeaders() : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("Could not reach the server. Please try again later.");
  }
  if (response.ok) return response.json().catch(() => ({}));
  if (response.status === 404 || response.status === 501) {
    throw unavailableError("Authentication");
  }
  const data = await response.json().catch(() => ({}));
  const err = new Error(
    data.error || data.message || `Request failed (${response.status}).`
  );
  err.status = response.status;
  err.fields = data.fields;
  throw err;
}

export async function login({ username, password }) {
  const data = await request(LOGIN_URL, {
    method: "POST",
    auth: false,
    body: { username, password },
  });
  storeToken(data.token);
  return { token: data.token || "", user: normalizeUser(data) };
}

export async function register(userData) {
  const data = await request(REGISTER_URL, {
    method: "POST",
    auth: false,
    body: userData,
  });
  if (data.token) storeToken(data.token);
  return { token: data.token || "", user: normalizeUser(data) };
}

export async function getCurrentUser() {
  const data = await request(ME_URL);
  return normalizeUser(data);
}

export async function updateProfile(profileData) {
  const data = await request(UPDATE_URL, { method: "POST", body: profileData });
  return normalizeUser(data);
}

export async function changePassword({ currentPassword, newPassword }) {
  const data = await request(CHANGE_PASSWORD_URL, {
    method: "POST",
    body: { currentPassword, newPassword },
  });
  return data;
}

export function logout() {
  clearToken();
}
