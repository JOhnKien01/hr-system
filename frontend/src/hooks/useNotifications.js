import { useCallback, useEffect, useRef, useState } from "react";

import { showError, showSuccess } from "../utils/toast";
import {
  getNotifications,
  getArchivedNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markNotificationAsUnread,
  archiveNotification,
  restoreNotification,
  markAllNotificationsAsRead,
} from "../api/notificationApi";

// =========================================================
// NOTIFICATIONS HOOK
//
// One owner of the notification lifecycle state: the active
// inbox (non-archived), the archived inbox, and the per-user
// counts. Both the navbar dropdown and the Notification Center
// page use it.
//
// Synchronization: on mount every consumer fetches. After any
// successful mutation the consumer dispatches the global
// `notifications-changed` event, and every OTHER mounted
// consumer refetches silently — so the navbar badge and the
// full center stay in step without polling the page.
//
// { poll: true } additionally refreshes on the documented
// cadence: every 5 minutes, on window focus and on the tab
// becoming visible (the navbar dropdown's pattern).
// =========================================================

const SYNC_EVENT = "notifications-changed";

export default function useNotifications({ poll = false } = {}) {
  const [notifications, setNotifications] = useState([]);
  const [archived, setArchived] = useState([]);
  const [counts, setCounts] = useState({ unread: 0, archived: 0 });
  const [filteredCounts, setFilteredCounts] = useState({ all: 0, unread: 0, archived: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Date filter (Notification Center). Defaults to "all" (All Time).
  const [dateFilter, setDateFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const dateFilterRef = useRef(dateFilter);
  const dateFromRef = useRef(dateFrom);
  const dateToRef = useRef(dateTo);
  useEffect(() => { dateFilterRef.current = dateFilter; }, [dateFilter]);
  useEffect(() => { dateFromRef.current = dateFrom; }, [dateFrom]);
  useEffect(() => { dateToRef.current = dateTo; }, [dateTo]);
  // Per-notification mutation lock: one id at a time, no double submits.
  const [pendingIds, setPendingIds] = useState(() => new Set());

  // Refs so the polling focus handler never captures stale values.
  const loadingRef = useRef(false);
  const mountedRef = useRef(true);
  const skipSyncRef = useRef(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    mountedRef.current = true;
    if (!silent) setLoading(true);
    try {
      const [notifRes, archivedRes, countRes] = await Promise.all([
        getNotifications({ limit: 100, dateFilter: dateFilterRef.current, dateFrom: dateFromRef.current, dateTo: dateToRef.current }),
        getArchivedNotifications({ limit: 100, dateFilter: dateFilterRef.current, dateFrom: dateFromRef.current, dateTo: dateToRef.current }),
        getUnreadNotificationCount(),
      ]);
      if (notifRes?.notifications) setNotifications(notifRes.notifications);
      if (archivedRes?.notifications) setArchived(archivedRes.notifications);
      if (notifRes?.counts) setFilteredCounts(notifRes.counts);
      else if (archivedRes?.counts) setFilteredCounts(archivedRes.counts);
      if (countRes) {
        setCounts({
          unread: countRes.unreadCount ?? countRes.count ?? 0,
          archived: countRes.archivedCount ?? 0,
        });
      }
      setError(null);
    } catch (err) {
      console.error("Failed to load notifications:", err);
      setError(err);
    } finally {
      loadingRef.current = false;
      if (mountedRef.current && !silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    // queueMicrotask keeps the first fetch off the synchronous effect path
    // (react-hooks/set-state-in-effect); it still runs before the browser
    // paints, so the loading state appears immediately.
    const initial = setTimeout(() => load(), 0);

    if (poll) {
      const timer = window.setInterval(() => load({ silent: true }), 5 * 60 * 1000);
      const onFocus = () => load({ silent: true });
      const onVisible = () => {
        if (document.visibilityState === "visible") load({ silent: true });
      };
      window.addEventListener("focus", onFocus);
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        clearTimeout(initial);
        window.clearInterval(timer);
        window.removeEventListener("focus", onFocus);
        document.removeEventListener("visibilitychange", onVisible);
      };
    }

    return () => {
      clearTimeout(initial);
      mountedRef.current = false;
    };
  }, [load, poll]);

  // Cross-consumer sync: another mounted consumer just mutated, refetch
  // silently. Our own mutations set the skip flag so we don't refetch twice
  // (they patch local state directly).
  useEffect(() => {
    const onSync = () => {
      if (skipSyncRef.current) {
        skipSyncRef.current = false;
        return;
      }
      load({ silent: true });
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [load]);

  const withPending = useCallback(async (id, run, patch) => {
    if (pendingIds.has(id)) return;
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      await run();
      patch();
      skipSyncRef.current = true;
      window.dispatchEvent(new Event(SYNC_EVENT));
    } catch (err) {
      console.error(err);
      showError(err.message || "Action failed");
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, [pendingIds]);

  const setRead = (id, value) =>
    setNotifications((prev) =>
      prev.map((n) =>
        (n.id || n.notification_id) === id ? { ...n, read: value, is_read: value } : n,
      ),
    );

  const markRead = (id) => {
    const target = notifications.find((n) => (n.id || n.notification_id) === id);
    const wasUnread = target ? !target.read : false;
    return withPending(id, () => markNotificationAsRead(id), () => {
      setRead(id, true);
      if (wasUnread) {
        setCounts((prev) => ({ ...prev, unread: Math.max(0, prev.unread - 1) }));
        setFilteredCounts((prev) => ({
          ...prev,
          unread: Math.max(0, (prev.unread || 0) - 1),
        }));
      }
    });
  };

  const markUnread = (id) => {
    const target = notifications.find((n) => (n.id || n.notification_id) === id);
    const wasRead = target ? !!target.read : false;
    return withPending(id, () => markNotificationAsUnread(id), () => {
      setRead(id, false);
      if (wasRead) {
        setCounts((prev) => ({ ...prev, unread: prev.unread + 1 }));
        setFilteredCounts((prev) => ({
          ...prev,
          unread: (prev.unread || 0) + 1,
        }));
      }
    });
  };

  // Archive/restore move the row between inboxes — refetch to stay consistent,
  // while applying an optimistic count nudge for immediate feedback.
  const archive = (id) => {
    const target = notifications.find((n) => (n.id || n.notification_id) === id);
    const wasUnread = target ? !target.read : false;
    return withPending(id, () => archiveNotification(id), () => {
      if (target) {
        setNotifications((prev) => prev.filter((n) => (n.id || n.notification_id) !== id));
        setArchived((prev) => [target, ...prev]);
      }
      setCounts((prev) => ({
        ...prev,
        unread: wasUnread ? Math.max(0, prev.unread - 1) : prev.unread,
        archived: prev.archived + 1,
      }));
      setFilteredCounts((prev) => ({
        ...prev,
        all: Math.max(0, (prev.all || 0) - 1),
        unread: wasUnread ? Math.max(0, (prev.unread || 0) - 1) : prev.unread || 0,
        archived: (prev.archived || 0) + 1,
      }));
      load({ silent: true });
      showSuccess("Notification archived.", { key: "notifications-archive" });
    });
  };

  const restore = (id) => {
    const target = archived.find((n) => (n.id || n.notification_id) === id);
    const wasUnread = target ? !target.read : false;
    return withPending(id, () => restoreNotification(id), () => {
      if (target) {
        setArchived((prev) => prev.filter((n) => (n.id || n.notification_id) !== id));
        setNotifications((prev) => [target, ...prev]);
      }
      setCounts((prev) => ({
        ...prev,
        unread: wasUnread ? prev.unread + 1 : prev.unread,
        archived: Math.max(0, prev.archived - 1),
      }));
      setFilteredCounts((prev) => ({
        ...prev,
        all: (prev.all || 0) + 1,
        unread: wasUnread ? (prev.unread || 0) + 1 : prev.unread || 0,
        archived: Math.max(0, (prev.archived || 0) - 1),
      }));
      load({ silent: true });
      showSuccess("Notification restored.", { key: "notifications-restore" });
    });
  };

  // Mark all applies to the ACTIVE inbox; archived rows are untouched.
  const markAllRead = useCallback(async () => {
    if (counts.unread === 0) return;
    try {
      await markAllNotificationsAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true, is_read: true })));
      setCounts((prev) => ({ ...prev, unread: 0 }));
      showSuccess("All notifications marked as read.", { key: "notifications-mark-all" });
      skipSyncRef.current = true;
      window.dispatchEvent(new Event(SYNC_EVENT));
    } catch (err) {
      console.error(err);
      showError(err.message || "Failed to mark all as read");
    }
  }, [counts.unread]);

  // Auto-reload when the date filter changes (Notification Center). The initial
  // run is handled by the mount effect above, so skip it here.
  const firstFilterRun = useRef(true);
  useEffect(() => {
    if (firstFilterRun.current) {
      firstFilterRun.current = false;
      return;
    }
    load({ silent: false });
  }, [dateFilter, dateFrom, dateTo, load]);

  return {
    notifications,
    archived,
    counts,
    filteredCounts,
    loading,
    error,
    pendingIds,
    reload: load,
    markRead,
    markUnread,
    archive,
    restore,
    markAllRead,
    dateFilter,
    dateFrom,
    dateTo,
    setDateFilter,
    setDateFrom,
    setDateTo,
  };
}
