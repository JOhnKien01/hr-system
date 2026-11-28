// Notification Center helpers shared by the navbar dropdown and the
// /notifications page. Pure functions so the tab behavior and the
// click-through routing stay identical in both faces of the feature.

// Tabs: "all" | "unread" | "archived".
// Category: notification event type ("birthday", "suspension_ended", ...).
export const NOTIFICATION_CATEGORY_OPTIONS = [
  { value: "all", label: "All Categories" },
  { value: "birthday", label: "Birthday" },
  { value: "retirement", label: "Retirement" },
  { value: "optional_retirement", label: "Optional Retirement" },
  { value: "archive", label: "Archive" },
  { value: "contract_expiration", label: "Contract Expiration" },
  { value: "contract_ended", label: "Contract Ended" },
  { value: "suspension_ended", label: "Suspension Ended" },
];

export function filterNotifications({ all = [], archived = [], tab = "all", category = "all" } = {}) {
  let list = tab === "archived" ? archived : tab === "unread" ? all.filter((n) => !n.read) : all;
  if (category && category !== "all") {
    list = list.filter((n) => n.type === category);
  }
  return list;
}

// Empty-state copy per tab (record kept, never deleted — archived data is) and
// per category when a category filter is active.
export function emptyStateCopy(tab, category = "all") {
  const copy = {
    all: { title: "No notifications yet", description: "You're all caught up. New notifications will appear here." },
    unread: { title: "No unread notifications", description: "Everything has been read." },
    archived: { title: "No archived notifications", description: "Archived notifications are kept here for reference." },
  };
  const base = copy[tab] || copy.all;
  if (!category || category === "all") return base;
  const label = NOTIFICATION_CATEGORY_OPTIONS.find((option) => option.value === category)?.label || category;
  return { title: `No ${label} notifications`, description: `No ${label.toLowerCase()} notifications to show right now.` };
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
