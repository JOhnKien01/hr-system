import { fetchWithTimeout } from "../utils/fetchWithTimeout.js";

const API_URL = import.meta.env?.VITE_API_URL?.trim() || "/api";

async function readError(response, fallback) {
  const data = await response.json().catch(() => ({}));
  const err = new Error(data.error || data.message || fallback);
  return err;
}

export async function getNotifications(params = {}) {
  const query = new URLSearchParams();
  if (params.limit) query.append("limit", params.limit);
  if (params.offset) query.append("offset", params.offset);
  if (params.unreadOnly) query.append("unreadOnly", "true");
  if (params.filter) query.append("filter", params.filter);
  
  const queryString = query.toString();
  const endpoint = queryString ? `${API_URL}/notifications?${queryString}` : `${API_URL}/notifications`;
  
  const response = await fetchWithTimeout(endpoint, {
    method: "GET",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Failed to fetch notifications");
  return response.json();
}

export async function getUnreadNotificationCount() {
  const response = await fetchWithTimeout(`${API_URL}/notifications/unread-count`, {
    method: "GET",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Failed to fetch unread count");
  return response.json();
}

export async function markNotificationAsRead(id) {
  const response = await fetchWithTimeout(`${API_URL}/notifications/${id}/read`, {
    method: "PUT",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Failed to mark notification as read");
  return response.json();
}

export async function markAllNotificationsAsRead() {
  const response = await fetchWithTimeout(`${API_URL}/notifications/mark-all-read`, {
    method: "PUT",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Failed to mark all notifications as read");
  return response.json();
}

export async function deleteNotification(id) {
  const response = await fetchWithTimeout(`${API_URL}/notifications/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Failed to delete notification");
  return response.json();
}

export async function triggerHRMaintenance() {
  const response = await fetchWithTimeout(`${API_URL}/notifications/maintenance/trigger`, {
    method: "POST",
    credentials: "include",
  });
  if (!response.ok) throw await readError(response, "Failed to trigger maintenance");
  return response.json();
}
