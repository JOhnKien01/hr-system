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

export async function deleteAdminUser(userId) {
  const response = await fetchWithTimeout(`${API_URL}/admin/users/${userId}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) await readError(response, "Failed to delete user.");
  return response.json();
}