const { pool } = require('../config/db');
const { createLogger, formatError } = require('./logger');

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

async function getNotifications({ limit = 50, offset = 0, unreadOnly = false, db = pool } = {}) {
  try {
    let query = `SELECT * FROM notifications ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    const params = [Number(limit), Number(offset)];
    if (unreadOnly) {
      query = `SELECT * FROM notifications WHERE is_read = 0 ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    }
    const [rows] = await db.query(query, params);
    return rows;
  } catch (err) {
    log.error('get_notifications_failed', { error: formatError(err) });
    throw err;
  }
}

async function getUnreadCount(db = pool) {
  try {
    const [[{ count }]] = await db.query('SELECT COUNT(*) as count FROM notifications WHERE is_read = 0');
    return count;
  } catch (err) {
    log.error('get_unread_count_failed', { error: formatError(err) });
    return 0;
  }
}

async function deleteNotification(notificationId, db = pool) {
  try {
    await db.query('DELETE FROM notifications WHERE notification_id = ?', [notificationId]);
    return true;
  } catch (err) {
    log.error('delete_notification_failed', { error: formatError(err) });
    throw err;
  }
}

async function markAsRead(notificationId, db = pool) {
  try {
    await db.query('UPDATE notifications SET is_read = 1, read_at = NOW() WHERE notification_id = ?', [notificationId]);
    return true;
  } catch (err) {
    log.error('mark_read_failed', { error: formatError(err) });
    throw err;
  }
}

async function markAllAsRead(db = pool) {
  try {
    await db.query('UPDATE notifications SET is_read = 1, read_at = NOW() WHERE is_read = 0');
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
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  recordMaintenanceExecution,
  recordMaintenanceExecutionDetail,
  hasRecentExecution,
};
