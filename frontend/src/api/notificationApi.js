import { fetchWithTimeout } from "../utils/fetchWithTimeout.js";

const API_URL = import.meta.env?.VITE_API_URL?.trim() || "/api";

async function readError(response, fallback) {
  const data = await response.json().catch(() => ({}));
  const err = new Error(data.error || data.message || fallback);
  return err;
}

async function request(path, options, fallback) {
  const response = await fetchWithTimeout(`${API_URL}${path}`, {
    credentials: "include",
    ...options,
  });
  if (!response.ok) throw await readError(response, fallback);
  return response.json();
}

function appendDateParams(query, params = {}) {
  if (params.dateFilter && params.dateFilter !== "all") query.append("dateFilter", params.dateFilter);
  if (params.dateFrom) query.append("from", params.dateFrom);
  if (params.dateTo) query.append("to", params.dateTo);
}

export async function getNotifications(params = {}) {
  const query = new URLSearchParams();
  if (params.limit) query.append("limit", params.limit);
  if (params.offset) query.append("offset", params.offset);
  if (params.unreadOnly) query.append("unreadOnly", "true");
  if (params.filter) query.append("filter", params.filter);
  appendDateParams(query, params);

  const queryString = query.toString();
  return request(queryString ? `/notifications?${queryString}` : "/notifications", {}, "Failed to fetch notifications");
}

export async function getArchivedNotifications(params = {}) {
  const query = new URLSearchParams();
  if (params.limit) query.append("limit", params.limit);
  if (params.offset) query.append("offset", params.offset);
  appendDateParams(query, params);

  const queryString = query.toString();
  return request(
    queryString ? `/notifications/archived?${queryString}` : "/notifications/archived",
    {},
    "Failed to fetch archived notifications"
  );
}

export async function getUnreadNotificationCount() {
  return request("/notifications/unread-count", {}, "Failed to fetch unread count");
}

export async function markNotificationAsRead(id) {
  return request(`/notifications/${id}/read`, { method: "PUT" }, "Failed to mark notification as read");
}

export async function markNotificationAsUnread(id) {
  return request(`/notifications/${id}/unread`, { method: "PUT" }, "Failed to mark notification as unread");
}

export async function archiveNotification(id) {
  return request(`/notifications/${id}/archive`, { method: "PUT" }, "Failed to archive notification");
}

export async function restoreNotification(id) {
  return request(`/notifications/${id}/restore`, { method: "PUT" }, "Failed to restore notification");
}

export async function markAllNotificationsAsRead() {
  return request("/notifications/mark-all-read", { method: "PUT" }, "Failed to mark all notifications as read");
}

export async function triggerHRMaintenance() {
  return request("/notifications/maintenance/trigger", { method: "POST" }, "Failed to trigger maintenance");
}
