// Notification Center helpers shared by the navbar dropdown and the
// /notifications page. Pure functions so the tab behavior and the
// click-through routing stay identical in both faces of the feature.

// Tabs: "all" | "unread" | "archived".
export function filterNotifications({ all = [], archived = [], tab = "all" } = {}) {
  if (tab === "archived") return archived;
  if (tab === "unread") return all.filter((n) => !n.read);
  return all;
}

// Empty-state copy per tab (record kept, never deleted — archived data is).
export function emptyStateCopy(tab) {
  const copy = {
    all: { title: "No notifications yet", description: "You're all caught up. New notifications will appear here." },
    unread: { title: "No unread notifications", description: "Everything has been read." },
    archived: { title: "No archived notifications", description: "Archived notifications are kept here for reference." },
  };
  return copy[tab] || copy.all;
}

// Where a notification click navigates. Returns { path, state } or null
// (meaning: just mark it read and stay put) — mirrors the routing rules the
// navbar dropdown has always used.
export function getNotificationTarget(notification) {
  if (!notification) return null;

  const { type = "", related_personnel_id: relatedId } = notification;
  const personnel = notification.personnel;
  const firstPerson = Array.isArray(personnel) && personnel.length >= 1 ? personnel[0] : null;
  const firstId = firstPerson?.personnel_id;

  if (type === "birthday") {
    if (relatedId) return { path: `/employee/${relatedId}`, state: { tab: "personal" } };
    if (firstId) return { path: `/employee/${firstId}`, state: { tab: "personal" } };
    return null;
  }
  if (type === "optional_retirement") {
    if (firstId) return { path: `/employee/${firstId}` };
    return { path: "/employees", state: { filter: "optional_retirement" } };
  }
  if (type === "retirement" || type === "archive") {
    if (relatedId) return { path: `/employee/${relatedId}`, state: { tab: "personal" } };
    if (firstId) return { path: `/employee/${firstId}`, state: { tab: "personal" } };
    return { path: "/employees/state/archived" };
  }
  if (type === "contract_expiration" || type === "contract_ended") {
    return { path: "/contract-of-service" };
  }
  if (type === "suspension_ended") {
    if (relatedId) return { path: `/employee/${relatedId}`, state: { tab: "suspension" } };
    if (firstId) return { path: `/employee/${firstId}`, state: { tab: "suspension" } };
    return { path: "/employees" };
  }
  if (relatedId) {
    return { path: `/employee/${relatedId}`, state: { tab: "personal" } };
  }
  return null;
}
