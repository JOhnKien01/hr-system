const { createLogger, formatError } = require('../utils/logger');
const { getNotifications, getUnreadCount, markAsRead, markAllAsRead, deleteNotification } = require('../utils/notificationService');
const { pool } = require('../config/db');

const log = createLogger('notification-controller');

exports.getAllNotifications = async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const offset = parseInt(req.query.offset) || 0;
    const unreadOnly = req.query.unreadOnly === 'true' || req.query.filter === 'unread';
    
    const notifications = await getNotifications({ limit, offset, unreadOnly });
    
    // Format for frontend
    const formatNotif = (notif) => {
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
        read: notif.is_read === 1,
        is_read: notif.is_read === 1,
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
    };
    
    const formatted = notifications.map(formatNotif);
    
    res.json({ notifications: formatted, success: true });
  } catch (err) {
    log.error('get_all_notifications_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

exports.getUnreadNotificationCount = async (req, res) => {
  try {
    const count = await getUnreadCount();
    res.json({ count, unreadCount: count, success: true });
  } catch (err) {
    log.error('get_unread_count_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

exports.markNotificationAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    await markAsRead(id);
    res.json({ success: true, message: 'Notification marked as read' });
  } catch (err) {
    log.error('mark_notification_read_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

exports.markAllNotificationsAsRead = async (req, res) => {
  try {
    await markAllAsRead();
    res.json({ success: true, message: 'All notifications marked as read' });
  } catch (err) {
    log.error('mark_all_notifications_read_failed', { error: formatError(err) });
    res.status(500).json({ error: err.message, success: false });
  }
};

exports.deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;
    await deleteNotification(id);
    res.json({ success: true, message: 'Notification deleted' });
  } catch (err) {
    log.error('delete_notification_failed', { error: formatError(err) });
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
