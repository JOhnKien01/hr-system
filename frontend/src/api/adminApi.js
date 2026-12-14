import { fetchWithTimeout } from "../utils/fetchWithTimeout.js";
import API_URL from "./apiBase.js";

async function readError(response, fallback) {
  const data = await response.json().catch(() => ({}));
  const err = new Error(data.error || data.message || fallback);
  err.status = response.status;
  throw err;
}

export async function getAdminUsers() {
  const response = await fetchWithTimeout(`${API_URL}/admin/users`, {
    credentials: "include",
  });
  if (!response.ok) await readError(response, "Failed to load users.");
  return response.json();
}

export async function updateAdminUserStatus(userId, status, passcode) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/status`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, passcode }),
  });
  if (!response.ok) await readError(response, "Failed to update user status.");
  return response.json();
}

export async function deleteAdminUser(userId, passcode) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}`, {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });
  if (!response.ok) await readError(response, "Failed to delete user.");
  return response.json();
}

export async function getAdminUserPermissions(userId) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/permissions`, {
    credentials: "include",
  });
  if (!response.ok) await readError(response, "Failed to load user permissions.");
  return response.json();
}

export async function updateAdminUserPermissions(userId, permissions, passcode) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/permissions`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ permissions, passcode }),
  });
  if (!response.ok) await readError(response, "Failed to save user permissions.");
  return response.json();
}

export async function updateUserRole(userId, role, passcode) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/role`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role, passcode }),
  });
  if (!response.ok) await readError(response, "Failed to update role.");
  return response.json();
}

// Read-only deployment information for Settings -> Configuration. The response
// never carries a password, a session secret or a backup key.
export async function getAdminConfiguration() {
  const response = await fetchWithTimeout(`${API_URL}/admin/configuration`, {
    credentials: "include",
  });
  if (!response.ok) await readError(response, "Failed to load the configuration.");
  return response.json();
}

// A real round trip against the database this backend is configured with.
export async function testAdminDatabaseConnection() {
  const response = await fetchWithTimeout(`${API_URL}/admin/configuration/test-database`, {
    method: "POST",
    credentials: "include",
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok && data.ok === true, status: response.status, ...data };
}

export async function resetAdminUserPermissions(userId, passcode) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/permissions/reset`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode }),
  });
  if (!response.ok) await readError(response, "Failed to reset user permissions.");
  return response.json();
}