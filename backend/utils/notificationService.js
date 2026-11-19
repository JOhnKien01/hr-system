const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');
const { publish } = require('./realtime');

const log = createLogger('notifications');

const NOTIFICATION_TYPES = {
  RETIREMENT: 'retirement',
  OPTIONAL_RETIREMENT: 'optional_retirement',
  ARCHIVE: 'archive',
  CONTRACT_EXPIRATION: 'contract_expiration',
  CONTRACT_ENDED: 'contract_ended',
  BIRTHDAY: 'birthday',
  SUSPENSION_ENDED: 'suspension_ended',
  PERSONNEL_UPDATE: 'personnel_update',
  SYSTEM_MAINTENANCE: 'system_maintenance',
  SUCCESS: 'success',
  WARNING: 'warning',
  ERROR: 'error',
};

// ─────────────────────────────────────────────────────────────────────────────
// Per-recipient state model (Notification Center redesign)
//
// `notifications` stays the shared event store: one row per generated event,
// addressed to no one. Every recipient owns a row in `user_notifications`
// holding THEIR read_at / archived_at. Read/archive operations always run
// WHERE notification_id = ? AND user_id = ?, so one user's action can never
// touch another recipient's state. The legacy notifications.is_read/read_at
// columns are kept but no longer read or written.
// ─────────────────────────────────────────────────────────────────────────────

async function createNotification({
  type = NOTIFICATION_TYPES.SUCCESS,
  category = 'system',
  title,
  description,
  message = null,
  icon = null,
  relatedPersonnelId = null,
  relatedRecordId = null,
  relatedRecordType = null,
  actionUrl = null,
  reason = null,
  dedupKey = null,
  db = pool,
} = {}) {
  if (!title || !description) {
    throw new Error('Notification title and description are required');
  }

  try {
    const [result] = await db.query(
      `INSERT INTO notifications 
       (type, category, title, description, message, icon, related_personnel_id, related_record_id, related_record_type, action_url, reason, dedup_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        type,
        category,
        title,
        description,
        message || description,
        icon,
        relatedPersonnelId,
        relatedRecordId,
        relatedRecordType,
        actionUrl,
        reason,
        dedupKey,
      ]
    );

    // Fan-out: one recipient row per active account, so every user gets their
    // own read/archive state for this event. INSERT IGNORE + the unique
    // (notification_id, user_id) pair make it duplicate-safe and idempotent.
    // Best-effort (logged, never thrown): a fan-out failure must not break the
    // caller's job; the event row itself still exists and can be backfilled.
    if (result.insertId) {
      try {
        await db.query(
          `INSERT IGNORE INTO user_notifications (notification_id, user_id)
            SELECT ?, id FROM users WHERE status = 'active'`,
          [result.insertId]
        );
      } catch (fanoutErr) {
        log.error('notification_fanout_failed', {
          error: formatError(fanoutErr),
          notificationId: result.insertId,
        });
      }
    }

    // Auto-committed INSERT above; a duplicate-key no-op never reaches here.
    publish('notification.created', { id: result.insertId });
    return { notification_id: result.insertId };
  } catch (err) {
    // Safety: a unique dedup_key guarantees a notification fires only once
    // even under concurrent job runs / restarts. Treat a duplicate as a no-op.
    if (err && (err.code === 'ER_DUP_ENTRY' || /Duplicate entry/i.test(err.message || ''))) {
      log.info('create_notification_duplicate_prevented', { type, dedupKey });
      return { notification_id: null, duplicate: true };
    }
    log.error('create_notification_failed', { error: formatError(err), title });
    throw err;
  }
}

async function createBulkNotifications(notifications = [], db = pool) {
  if (!Array.isArray(notifications) || notifications.length === 0) {
    return [];
  }
  const results = [];
  for (const notification of notifications) {
    try {
      const result = await createNotification({ ...notification, db });
      results.push(result);
    } catch (err) {
      log.error('bulk_notification_failed', { error: formatError(err) });
    }
  }
  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// Date filtering helper (Notification Center). All filtering is on the
// notification's original created_at timestamp in the session timezone
// (Asia/Manila, set in config/db.js). Returns { sql, params } to append to
// a WHERE clause. 'all' (default) applies no filter.
// ─────────────────────────────────────────────────────────────────────────────
const VALID_DATE_FILTERS = new Set([
  'all', 'today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'custom',
]);

function normalizeDateFilter(value) {
  const v = String(value || 'all').toLowerCase();
  return VALID_DATE_FILTERS.has(v) ? v : 'all';
}

function dateFilterCondition(filter, from, to) {
  const f = normalizeDateFilter(filter);
  switch (f) {
    case 'today':
      return { sql: 'AND DATE(n.created_at) = CURDATE()', params: [] };
    case 'yesterday':
      return { sql: 'AND DATE(n.created_at) = CURDATE() - INTERVAL 1 DAY', params: [] };
    case 'this_week':
      return {
        sql: 'AND n.created_at >= (CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY) ' +
             'AND n.created_at < (CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY + INTERVAL 7 DAY)',
        params: [],
      };
    case 'last_week':
      return {
        sql: 'AND n.created_at >= (CURDATE() - INTERVAL (WEEKDAY(CURDATE()) + 7) DAY) ' +
             'AND n.created_at < (CURDATE() - INTERVAL WEEKDAY(CURDATE()) DAY)',
        params: [],
      };
    case 'this_month':
      return {
        sql: 'AND YEAR(n.created_at) = YEAR(CURDATE()) AND MONTH(n.created_at) = MONTH(CURDATE())',
        params: [],
      };
    case 'last_month':
      return {
        sql: 'AND YEAR(n.created_at) = YEAR(CURDATE() - INTERVAL 1 MONTH) ' +
             'AND MONTH(n.created_at) = MONTH(CURDATE() - INTERVAL 1 MONTH)',
        params: [],
      };
    case 'custom': {
      // Validate YYYY-MM-DD; fall back to "all" on bad input.
      const okFrom = /^\d{4}-\d{2}-\d{2}$/.test(String(from || ''));
      const okTo = /^\d{4}-\d{2}-\d{2}$/.test(String(to || ''));
      if (!okFrom || !okTo) return { sql: '', params: [] };
      return {
        sql: 'AND DATE(n.created_at) >= ? AND DATE(n.created_at) <= ?',
        params: [from, to],
      };
    }
    default:
      return { sql: '', params: [] };
  }
}

// Active (non-archived) inbox for ONE user, newest event first.
async function getNotifications({ userId, limit = 50, offset = 0, unreadOnly = false, dateFilter, dateFrom, dateTo, db = pool } = {}) {
  try {
    const { sql: dateSql, params: dateParams } = dateFilterCondition(dateFilter, dateFrom, dateTo);
    const unreadClause = unreadOnly ? 'AND un.read_at IS NULL' : '';
    const query = `
      SELECT n.*, un.read_at, un.archived_at
        FROM user_notifications un
        JOIN notifications n ON n.notification_id = un.notification_id
       WHERE un.user_id = ?
         AND un.archived_at IS NULL
         ${unreadClause}
         ${dateSql}
       ORDER BY n.created_at DESC
       LIMIT ? OFFSET ?`;
    const params = [userId, ...dateParams, Number(limit), Number(offset)];
    const [rows] = await db.query(query, params);
    return rows;
  } catch (err) {
    log.error('get_notifications_failed', { error: formatError(err) });
    throw err;
  }
}

// Archived inbox for ONE user, most recently archived first.
async function getArchivedNotifications({ userId, limit = 50, offset = 0, dateFilter, dateFrom, dateTo, db = pool } = {}) {
  try {
    const { sql: dateSql, params: dateParams } = dateFilterCondition(dateFilter, dateFrom, dateTo);
    const [rows] = await db.query(
      `
      SELECT n.*, un.read_at, un.archived_at
        FROM user_notifications un
        JOIN notifications n ON n.notification_id = un.notification_id
       WHERE un.user_id = ?
         AND un.archived_at IS NOT NULL
         ${dateSql}
       ORDER BY un.archived_at DESC
       LIMIT ? OFFSET ?`,
      [userId, ...dateParams, Number(limit), Number(offset)]
    );
    return rows;
  } catch (err) {
    log.error('get_archived_notifications_failed', { error: formatError(err) });
    throw err;
  }
}

// Counts (all/unread/archived) for ONE user, optionally date-filtered on created_at.
async function getNotificationCounts(userId, opts = {}, db = pool) {
  // Backwards-compatible: getNotificationCounts(userId, db) still works.
  if (opts && typeof opts.query === 'function') {
    db = opts;
    opts = {};
  }
  const { dateFilter, dateFrom, dateTo } = opts || {};
  const { sql: dateSql, params: dateParams } = dateFilterCondition(dateFilter, dateFrom, dateTo);
  try {
    const [rows] = await db.query(
      `SELECT
         COALESCE(SUM(un.archived_at IS NULL), 0) AS all_count,
         COALESCE(SUM(un.archived_at IS NULL AND un.read_at IS NULL), 0) AS unread,
         COALESCE(SUM(un.archived_at IS NOT NULL), 0) AS archived
       FROM user_notifications un
       JOIN notifications n ON n.notification_id = un.notification_id
       WHERE un.user_id = ?
         ${dateSql.replace(/n\.created_at/g, 'n.created_at')}`,
      [userId, ...dateParams]
    );
    return {
      all: Number(rows[0].all_count) || 0,
      unread: Number(rows[0].unread) || 0,
      archived: Number(rows[0].archived) || 0,
    };
  } catch (err) {
    log.error('get_notification_counts_failed', { error: formatError(err) });
    return { all: 0, unread: 0, archived: 0 };
  }
}

// Total counts endpoint's per-user equivalent of the old getUnreadCount.
async function getUnreadCount(userId, db = pool) {
  const counts = await getNotificationCounts(userId, db);
  return counts.unread;
}

// TRUE when this user holds a state row for the notification — used to
// distinguish "not yours / doesn't exist" (404) from a no-op transition.
async function ensureUserNotification(notificationId, userId, db = pool) {
  try {
    const [rows] = await db.query(
      'SELECT 1 FROM user_notifications WHERE notification_id = ? AND user_id = ? LIMIT 1',
      [notificationId, userId]
    );
    return rows.length > 0;
  } catch (err) {
    log.error('ensure_user_notification_failed', { error: formatError(err) });
    throw err;
  }
}

// COALESCE keeps the FIRST read_at on a repeat click instead of moving it.
async function markAsRead(notificationId, userId, db = pool) {
  try {
    await db.query(
      'UPDATE user_notifications SET read_at = COALESCE(read_at, NOW()) WHERE notification_id = ? AND user_id = ?',
      [notificationId, userId]
    );
    return true;
  } catch (err) {
    log.error('mark_read_failed', { error: formatError(err) });
    throw err;
  }
}

async function markAsUnread(notificationId, userId, db = pool) {
  try {
    await db.query(
      'UPDATE user_notifications SET read_at = NULL WHERE notification_id = ? AND user_id = ?',
      [notificationId, userId]
    );
    return true;
  } catch (err) {
    log.error('mark_unread_failed', { error: formatError(err) });
    throw err;
  }
}

// Archiving never touches read_at: the read/unread state is preserved and
// reappears when the notification is restored.
async function archiveNotification(notificationId, userId, db = pool) {
  try {
    await db.query(
      'UPDATE user_notifications SET archived_at = NOW() WHERE notification_id = ? AND user_id = ?',
      [notificationId, userId]
    );
    return true;
  } catch (err) {
    log.error('archive_notification_failed', { error: formatError(err) });
    throw err;
  }
}

async function restoreNotification(notificationId, userId, db = pool) {
  try {
    await db.query(
      'UPDATE user_notifications SET archived_at = NULL WHERE notification_id = ? AND user_id = ?',
      [notificationId, userId]
    );
    return true;
  } catch (err) {
    log.error('restore_notification_failed', { error: formatError(err) });
    throw err;
  }
}

// Applicable = this user's ACTIVE (non-archived) unread rows only. Archived row
// state and every other user's rows are untouched.
async function markAllAsRead(userId, db = pool) {
  try {
    await db.query(
      `UPDATE user_notifications
          SET read_at = COALESCE(read_at, NOW())
        WHERE user_id = ? AND archived_at IS NULL AND read_at IS NULL`,
      [userId]
    );
    return true;
  } catch (err) {
    log.error('mark_all_read_failed', { error: formatError(err) });
    throw err;
  }
}

async function recordMaintenanceExecution({
  executionId,
  jobType,
  status,
  affectedCount = 0,
  successCount = 0,
  failedCount = 0,
  summary = null,
  errorDetails = null,
  triggeredBy = 'system',
  db = pool,
} = {}) {
  try {
    await db.query(
      `INSERT INTO hr_maintenance_executions 
       (execution_id, job_type, status, started_at, completed_at, affected_count, success_count, failed_count, summary, error_details, triggered_by)
       VALUES (?, ?, ?, NOW(), NOW(), ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE 
         status = VALUES(status),
         completed_at = NOW(),
         affected_count = VALUES(affected_count),
         success_count = VALUES(success_count),
         failed_count = VALUES(failed_count),
         summary = VALUES(summary),
         error_details = VALUES(error_details)`,
      [
        executionId,
        jobType,
        status,
        affectedCount,
        successCount,
        failedCount,
        summary ? JSON.stringify(summary) : null,
        errorDetails,
        triggeredBy,
      ]
    );
    return true;
  } catch (err) {
    log.error('record_maintenance_execution_failed', { error: formatError(err) });
    throw err;
  }
}

async function recordMaintenanceExecutionDetail({
  executionId,
  actionPerformed,
  personnelId = null,
  relatedRecordId = null,
  relatedRecordType = null,
  reason = null,
  success = true,
  errorMessage = null,
  db = pool,
} = {}) {
  try {
    await db.query(
      `INSERT INTO hr_maintenance_execution_details 
       (execution_id, action_performed, personnel_id, related_record_id, related_record_type, reason, success, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [executionId, actionPerformed, personnelId, relatedRecordId, relatedRecordType, reason, success ? 1 : 0, errorMessage]
    );
    return true;
  } catch (err) {
    log.error('record_maintenance_detail_failed', { error: formatError(err) });
    throw err;
  }
}

async function hasRecentExecution(jobType, withinMinutes = 60, db = pool) {
  try {
    const [[row]] = await db.query(
      `SELECT execution_id FROM hr_maintenance_executions 
       WHERE job_type = ? AND status = 'completed' AND completed_at > DATE_SUB(NOW(), INTERVAL ? MINUTE)
       ORDER BY completed_at DESC LIMIT 1`,
      [jobType, withinMinutes]
    );
    return !!row;
  } catch (err) {
    log.error('check_recent_execution_failed', { error: formatError(err) });
    return false;
  }
}

module.exports = {
  NOTIFICATION_TYPES,
  createNotification,
  createBulkNotifications,
  getNotifications,
  getArchivedNotifications,
  getNotificationCounts,
  getUnreadCount,
  ensureUserNotification,
  markAsRead,
  markAsUnread,
  archiveNotification,
  restoreNotification,
  markAllAsRead,
  recordMaintenanceExecution,
  recordMaintenanceExecutionDetail,
  hasRecentExecution,
};