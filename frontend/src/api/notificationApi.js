import { apiRequest } from "./authApi";

export async function getNotifications(params = {}) {
  const query = new URLSearchParams();
  if (params.limit) query.append("limit", params.limit);
  if (params.offset) query.append("offset", params.offset);
  if (params.unreadOnly) query.append("unreadOnly", "true");
  if (params.filter) query.append("filter", params.filter);
  
  const queryString = query.toString();
  const endpoint = queryString ? `/notifications?${queryString}` : "/notifications";
  
  return apiRequest(endpoint, { method: "GET" });
}

export async function getUnreadNotificationCount() {
  return apiRequest("/notifications/unread-count", { method: "GET" });
}

export async function markNotificationAsRead(id) {
  return apiRequest(`/notifications/${id}/read`, { method: "PUT" });
}

export async function markAllNotificationsAsRead() {
  return apiRequest("/notifications/mark-all-read", { method: "PUT" });
}

export async function triggerHRMaintenance() {
  return apiRequest("/notifications/maintenance/trigger", { method: "POST" });
}
