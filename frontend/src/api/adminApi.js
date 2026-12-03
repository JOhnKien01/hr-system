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

export async function updateAdminUserStatus(userId, status) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/status`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!response.ok) await readError(response, "Failed to update user status.");
  return response.json();
}

export async function deleteAdminUser(userId) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}`, {
    method: "DELETE",
    credentials: "include",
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

export async function updateAdminUserPermissions(userId, permissions) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/permissions`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ permissions }),
  });
  if (!response.ok) await readError(response, "Failed to save user permissions.");
  return response.json();
}

export async function updateUserRole(userId, role) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/role`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!response.ok) await readError(response, "Failed to update role.");
  return response.json();
}

export async function resetAdminUserPermissions(userId) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}/permissions/reset`, {
    method: "POST",
    credentials: "include",
  });
  if (!response.ok) await readError(response, "Failed to reset user permissions.");
  return response.json();
}