const { createLogger, formatError } = require('../utils/logger');
const {
  getNotifications,
  getArchivedNotifications,
  getNotificationCounts,
  ensureUserNotification,
  markAsRead,
  markAsUnread,
  archiveNotification,
  restoreNotification,
  markAllAsRead,
} = require('../utils/notificationService');

const VALID_DATE_FILTERS = new Set([
  'all', 'today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'custom',
]);

function parseDateFilter(req) {
  const raw = String(req.query.dateFilter || 'all').toLowerCase();
  const filter = VALID_DATE_FILTERS.has(raw) ? raw : 'all';
  const from = (req.query.from || '').toString().trim();
  const to = (req.query.to || '').toString().trim();
  return { dateFilter: filter, dateFrom: from, dateTo: to };
}

// Path parameters are validated here with an inline check (this router does
// not mount the express-validator chain): a notification id is a positive int.
// Anything else is a client error, never a query.
function parseNotificationId(raw) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0 || String(value) !== String(raw).trim()) {
    return null;
  }
  return value;
}

exports.getAllNotifications = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const offset = parseInt(req.query.offset) || 0;
    const unreadOnly = req.query.unreadOnly === 'true' || req.query.filter === 'unread';
    const { dateFilter, dateFrom, dateTo } = parseDateFilter(req);

    const notifications = await getNotifications({
      userId: req.user.id, limit, offset, unreadOnly, dateFilter, dateFrom, dateTo,
    });

    const counts = await getNotificationCounts(req.user.id, { dateFilter, dateFrom, dateTo });

    const formatted = notifications.map(formatNotification);

    res.json({ notifications: formatted, counts, success: true });
  } catch (err) {
    log.error('get_all_notifications_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

exports.getArchivedNotificationsList = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const offset = parseInt(req.query.offset) || 0;
    const { dateFilter, dateFrom, dateTo } = parseDateFilter(req);

    const notifications = await getArchivedNotifications({
      userId: req.user.id, limit, offset, dateFilter, dateFrom, dateTo,
    });

    const counts = await getNotificationCounts(req.user.id, { dateFilter, dateFrom, dateTo });

    res.json({ notifications: notifications.map(formatNotification), counts, success: true });
  } catch (err) {
    log.error('get_archived_notifications_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

// `count`/`unreadCount` kept for the existing client contract; `archivedCount`
// added for the archived tab/badge.
exports.getUnreadNotificationCount = async (req, res) => {
  try {
    const counts = await getNotificationCounts(req.user.id);
    res.json({
      count: counts.unread,
      unreadCount: counts.unread,
      archivedCount: counts.archived,
      success: true,
    });
  } catch (err) {
    log.error('get_unread_count_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

// Shared shape for the single-notification lifecycle endpoints: validate the
// id, confirm the current user actually owns a state row (404 otherwise),
// then apply the transition. Transitions are idempotent by design:
// mark-read keeps the first read_at (COALESCE), re-archive moves archived_at.
async function handleNotificationAction(req, res, action, successMessage) {
  const id = parseNotificationId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Invalid notification id.' });
  }
  try {
    const exists = await ensureUserNotification(id, req.user.id);
    if (!exists) {
      return res.status(404).json({ error: 'Notification not found.' });
    }
    await action(id, req.user.id);
    res.json({ success: true, message: successMessage });
  } catch (err) {
    log.error('notification_action_failed', { error: formatError(err), notificationId: id });
    res.status(500).json({ error: err.message, success: false });
  }
}

exports.markNotificationAsRead = (req, res) =>
  handleNotificationAction(req, res, markAsRead, 'Notification marked as read');

exports.markNotificationAsUnread = (req, res) =>
  handleNotificationAction(req, res, markAsUnread, 'Notification marked as unread');

exports.archiveNotification = (req, res) =>
  handleNotificationAction(req, res, archiveNotification, 'Notification archived');

exports.restoreNotification = (req, res) =>
  handleNotificationAction(req, res, restoreNotification, 'Notification restored');

exports.markAllNotificationsAsRead = async (req, res) => {
  try {
    // Applicable = this user's active, unread rows only. Archived and already
    // read rows (plus every other user's rows) are untouched.
    await markAllAsRead(req.user.id);
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (err) {
    log.error('mark_all_notifications_read_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

exports.triggerMaintenance = async (req, res) => {
  try {
    const hrMaintenanceService = require('../services/hrMaintenanceService');
    const result = await hrMaintenanceService.runAllChecks({ triggeredBy: req.user?.username || 'manual' });
    res.json({ success: true, result });
  } catch (err) {
    log.error('trigger_maintenance_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

// Frontend shape — identical to the previous contract except that `read` now
// comes from the user's own user_notifications.read_at and `archived` from
// archived_at, so a client can route a row to the correct tab.
function formatNotification(notif) {
  let parsed = null;
  if (notif.message) {
    try {
      if (typeof notif.message === 'string' && notif.message.trim().startsWith('{')) {
        parsed = JSON.parse(notif.message);
      }
    } catch (e) {
      parsed = null;
    }
  }
  return {
    id: notif.notification_id,
    notification_id: notif.notification_id,
    type: notif.type,
    category: notif.category,
    title: notif.title,
    message: notif.description || notif.message,
    description: notif.description,
    time: formatTimeAgo(notif.created_at),
    created_at: notif.created_at,
    read: notif.read_at != null,
    is_read: notif.read_at != null,
    read_at: notif.read_at || null,
    archived: notif.archived_at != null,
    archived_at: notif.archived_at || null,
    icon: notif.icon,
    related_personnel_id: notif.related_personnel_id,
    related_record_id: notif.related_record_id,
    related_record_type: notif.related_record_type,
    action_url: notif.action_url,
    reason: notif.reason,
    data: parsed,
    personnel: parsed?.personnel || null,
    personnelCount: parsed?.count || null,
  };
}

function formatTimeAgo(date) {
  const now = new Date();
  const past = new Date(date);
  const diffMs = now - past;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;

  return past.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: past.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}
