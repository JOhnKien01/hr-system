// utils/auditLogger.js
//
// Persists human-readable activity events into the existing audit_log and
// system_log tables so the frontend History page can display them.
//
//   * audit_log   — employee-scoped events (created / updated / deleted /
//                   promoted / service-record changes). Carries personnel_id
//                   so the event can be linked back to the affected employee.
//   * system_log  — system-scoped events (logins, backups, cleanup jobs...).
//
// Both writes are fire-and-forget with a fallback to console logging: an
// audit failure must never break the business operation that triggered it.
//
// Usage:
//   const { logEmployeeEvent, logSystemEvent } = require('../utils/auditLogger');
//   await logEmployeeEvent({ personnelId, employeeName, action: 'created', ... });

const pool = require('../config/db').pool;
const { createLogger } = require('./logger');

const log = createLogger('audit');

const MODULES = {
  employee: 'Employee Management',
  contract: 'Contract of Service',
  serviceRecord: 'Service Record',
  lookup: 'Lookups',
  auth: 'Authentication',
  backup: 'Backup & Recovery',
  system: 'System',
};

// HTTP verb for an action — surfaced as the method badge on the History page.
function actionMethod(action) {
  const a = String(action || '').toLowerCase();
  if (a.startsWith('created') || a.startsWith('added')) return 'POST';
  if (a.startsWith('deleted') || a.startsWith('removed') || a.startsWith('archived')) return 'DELETE';
  if (a.startsWith('restored')) return 'POST';
  return 'PUT';
}

// Severity bucket for the History page filters/dots.
function actionSeverity(action) {
  const a = String(action || '').toLowerCase();
  if (a.startsWith('deleted') || a.startsWith('removed') || a.startsWith('archived')) return 'warning';
  if (a.includes('approved') || a.includes('promot')) return 'success';
  if (a.startsWith('failed') || a.startsWith('error')) return 'error';
  return 'info';
}

// "Maria Santos" → "Maria S." (privacy-friendlier and matches the UI style).
function shortName(fullName) {
  if (!fullName) return '';
  const parts = String(fullName).trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

// Writes one row into audit_log. Resolves (does not throw) on any failure.
async function logEmployeeEvent({
  personnelId = null,
  employeeName = '',
  action,
  category = MODULES.employee,
  oldValue = null,
  newValue = null,
  actor = 'System',
}) {
  try {
    await pool.query(
      `INSERT INTO audit_log (personnel_id, category, old_value, new_value, action, performed_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        personnelId,
        String(category).slice(0, 50),
        oldValue ? String(oldValue).slice(0, 255) : null,
        newValue ? String(newValue).slice(0, 255) : null,
        String(action).slice(0, 100),
        String(actor || 'System').slice(0, 150),
      ]
    );
    log.debug('audit_employee_event', { personnelId, action, actor });
  } catch (err) {
    // Never let audit failures break the business operation.
    log.error('audit_employee_event_failed', {
      personnelId,
      action,
      error: err.message,
    });
  }
}

// Writes one row into system_log. Resolves (does not throw) on any failure.
async function logSystemEvent({ action, description, actor = 'System' }) {
  try {
    await pool.query(
      `INSERT INTO system_log (performed_by, action, description)
       VALUES (?, ?, ?)`,
      [
        String(actor || 'System').slice(0, 150),
        String(action).slice(0, 100),
        String(description || '').slice(0, 255),
      ]
    );
    log.debug('audit_system_event', { action, actor });
  } catch (err) {
    log.error('audit_system_event_failed', { action, error: err.message });
  }
}

module.exports = {
  MODULES,
  actionMethod,
  actionSeverity,
  shortName,
  logEmployeeEvent,
  logSystemEvent,
};
