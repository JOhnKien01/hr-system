import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Bell } from "lucide-react";
import SelectDropdown from "../components/ui/SelectDropdown";

import useNotifications from "../hooks/useNotifications";
import NotificationItem from "../components/notifications/NotificationItem";
import { filterNotifications, emptyStateCopy, getNotificationTarget, NOTIFICATION_CATEGORY_OPTIONS } from "../utils/notificationCenter";
import "../styles/pages/NotificationCenter.css";

export default function NotificationCenterPage() {
  const navigate = useNavigate();
  const hook = useNotifications({ poll: false });

  const [activeTab, setActiveTab] = useState("all");
  const [activeCategory, setActiveCategory] = useState("all");

  const counts = {
    all: hook.filteredCounts.all || hook.notifications.length,
    unread: hook.filteredCounts.unread || hook.counts.unread,
    archived: hook.filteredCounts.archived || hook.counts.archived,
  };

  const items = filterNotifications({
    all: hook.notifications,
    archived: hook.archived,
    tab: activeTab,
    category: activeCategory,
  });

  const handleOpen = useCallback((notification) => {
    const id = notification.id || notification.notification_id;
    if (!notification.read) hook.markRead(id);
    const target = getNotificationTarget(notification);
    if (target) {
      navigate(target.path, { state: target.state });
    }
  }, [hook, navigate]);

  const empty = emptyStateCopy(activeTab, activeCategory);

  return (
    <>
      <Helmet>
        <title>Notifications | DOTr Human Resource Information System</title>
      </Helmet>

      <div className="page-shell notification-center-page-shell">
        <div className="notification-center-page">
          <header className="notification-center-page-header">
            <div className="notification-center-page-heading">
              <h1 className="page-title">Notification Center</h1>
              <p className="page-description">
                System notifications addressed to you. Archived notifications are kept for reference and are never deleted.
              </p>
              {hook.counts.unread > 0 && (
                <p className="notification-center-unread-count">
                  {hook.counts.unread} unread notification{hook.counts.unread > 1 ? "s" : ""}
                </p>
              )}
            </div>

            <div className="notification-center-page-actions">
              <button
                type="button"
                className="mark-all-button"
                onClick={hook.markAllRead}
                disabled={hook.counts.unread === 0}
              >
                Mark all as read
              </button>
            </div>
          </header>

          <div className="notification-tabs">
            {["all", "unread", "archived"].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`notification-tab ${activeTab === tab ? "notification-tab-active" : ""}`}
                onClick={() => setActiveTab(tab)}
                aria-pressed={activeTab === tab}
              >
                <span className="notification-tab-label">
                  {tab === "all" ? "All" : tab === "unread" ? "Unread" : "Archived"}
                </span>
                <span className={`notification-tab-count ${counts[tab] === 0 ? "notification-tab-count-zero" : ""}`}>
                  {counts[tab] > 99 ? "99+" : counts[tab]}
                </span>
              </button>
            ))}
          </div>

          <div className="notification-date-filter">
            <SelectDropdown
              id="notification-category-filter"
              value={activeCategory}
              options={NOTIFICATION_CATEGORY_OPTIONS}
              onChange={setActiveCategory}
              triggerClassName="notification-date-filter-trigger"
            />
            <SelectDropdown
              id="notification-date-filter"
              value={hook.dateFilter}
              options={[
                { value: "all", label: "All Time" },
                { value: "today", label: "Today" },
                { value: "yesterday", label: "Yesterday" },
                { value: "this_week", label: "This Week" },
                { value: "last_week", label: "Last Week" },
                { value: "this_month", label: "This Month" },
                { value: "last_month", label: "Last Month" },
                { value: "custom", label: "Custom Date Range" },
              ]}
              onChange={hook.setDateFilter}
              triggerClassName="notification-date-filter-trigger"
            />

            {hook.dateFilter === "custom" && (
              <div className="notification-date-filter-range">
                <input
                  type="date"
                  className="notification-date-filter-input"
                  value={hook.dateFrom}
                  onChange={(event) => hook.setDateFrom(event.target.value)}
                  aria-label="From date"
                />
                <span className="notification-date-filter-sep">to</span>
                <input
                  type="date"
                  className="notification-date-filter-input"
                  value={hook.dateTo}
                  onChange={(event) => hook.setDateTo(event.target.value)}
                  aria-label="To date"
                />
              </div>
            )}

            {hook.dateFilter !== "all" && (
              <button
                type="button"
                className="notification-date-filter-reset"
                onClick={() => hook.setDateFilter("all")}
              >
                Reset
              </button>
            )}
          </div>

          {hook.loading && items.length === 0 && (
            <div className="notification-loading">Loading notifications…</div>
          )}

          {hook.error && (
            <div className="notification-load-error" role="alert">
              Couldn't load notifications: {hook.error.message}
              <button type="button" onClick={() => hook.reload()}>
                Retry
              </button>
            </div>
          )}

          <div className="notification-list notification-list-page">
            {items.length > 0 ? (
              items.map((notification) => (
                <NotificationItem
                  key={notification.id || notification.notification_id}
                  notification={notification}
                  pending={hook.pendingIds}
                  onOpen={handleOpen}
                  actions={{
                    onMarkRead: hook.markRead,
                    onMarkUnread: hook.markUnread,
                    onArchive: hook.archive,
                    onRestore: hook.restore,
                  }}
                />
              ))
            ) : (
              !hook.loading && (
                <div className="no-notifications">
                  <Bell size={30} strokeWidth={1.4} />
                  <h4>{empty.title}</h4>
                  <p>{empty.description}</p>
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </>
  );
}
