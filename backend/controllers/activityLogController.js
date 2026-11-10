const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { actionMethod, actionSeverity } = require('../utils/auditLogger');
const { resolveAuditActor } = require('../utils/auditActor');

const log = createLogger('activity');

// ── History cleanup helpers ───────────────────────────────────────────────
function sanitizeScope(body) {
  const scope = String(body?.scope || '').trim().toLowerCase();
  if (['all', 'older_than', 'before'].includes(scope)) return scope;
  return null;
}

// `before` reaches SQL as a DATE comparison; only a real calendar date in
// YYYY-MM-DD form is accepted (an arbitrary string surfaces a MySQL error).
function normalizeBeforeDate(value) {
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Reject 2026-02-31, which Date would roll into March.
  return date.toISOString().slice(0, 10) === text ? text : null;
}

function scopeSummary(payload) {
  if (payload.scope === 'all') return 'All history logs';
  if (payload.scope === 'older_than') return `History logs older than ${payload.days} days`;
  if (payload.scope === 'before') return `History logs before ${payload.before}`;
  return 'Matching history logs';
}

// How many recent rows to pull from each table per request. The History page
// filters/searches/paginates client-side, so a bounded recent window is all
// it needs; 500 covers a long stretch of HR activity without heavy queries.
const RECENT_LIMIT = 500;

// "added employee record" → "Added Employee Record"
function titleFromAction(action) {
  return String(action || 'Event')
    .split(' ')
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(' ');
}

// Maps an audit_log row (employee-scoped event) into the History page's
// event shape. Description is composed here because audit_log only stores
// old/new values, not prose.
//
// NOTE ON DERIVED FIELDS: severity, method and employeeCategory are NOT stored.
// They are recomputed from the `action`/`category` columns on every request
// (see utils/auditLogger.actionSeverity / actionMethod). details carries the
// raw stored columns so the UI can show verifiable data instead of implying
// those derived values were persisted.
function mapAuditRow(row) {
  const employeeName = row.employee_name || null;
  const categoryModule = row.category || 'Employee Management';
  const employeeCategory = categoryModule === 'Contract of Service' ? 'contract' : 'official';
  const action = row.action || '';
  const method = actionMethod(action);
  const severity = actionSeverity(action);

  let description;
  let fields = [];
  if (action.startsWith('updated')) {
    fields = row.new_value ? row.new_value.split(', ').filter(Boolean) : [];
    description = fields.length
      ? `${fields.join(', ')} ${fields.length === 1 ? 'was' : 'were'} updated for ${employeeName || 'an employee'}.`
      : `The profile of ${employeeName || 'an employee'} was updated.`;
  } else if (action.startsWith('added') || action.startsWith('created')) {
    description = employeeName
      ? `A new record was created for ${employeeName}.`
      : 'A new employee record was created.';
  } else if (action.startsWith('removed') || action.startsWith('deleted') || action.startsWith('archived')) {
    description = `The employee record of ${row.old_value || employeeName || 'an employee'} was removed and archived.`;
  } else if (action.includes('promotion')) {
    description = row.new_value
      ? `A service record entry was approved — ${row.new_value}.`
      : 'A service record entry was approved.';
  } else {
    description = row.new_value || row.old_value || `${titleFromAction(action)}.`;
  }

  return {
    id: `a-${row.audit_log_id}`,
    type: 'employee',
    employeeCategory,
    method,
    title: titleFromAction(action),
    description,
    actor: row.performed_by || 'System',
    employee: employeeName,
    severity,
    timestamp: row.created_at,
    details: {
      fields,
      module: categoryModule,
      // Raw stored columns.
      source: 'audit_log',
      recordId: row.audit_log_id,
      action,
      // old_value/new_value are free-text detail (a field list, a date range,
      // a name) — not a before/after pair — so they travel as one string.
      detail: row.new_value || row.old_value || null,
      personnelId: row.personnel_id != null ? String(row.personnel_id) : null,
    },
  };
}

// Maps a system_log row (system-scoped event) into the same event shape.
// system_log has no old_value/new_value columns, so details.detail is only
// populated from the row's own description.
function mapSystemRow(row) {
  const action = row.action || '';
  return {
    id: `s-${row.system_log_id}`,
    type: 'system',
    employeeCategory: null,
    method: action.includes('login') || action.includes('logged in') ? null : actionMethod(action),
    title: titleFromAction(action),
    description: row.description || titleFromAction(action),
    actor: row.performed_by || 'System',
    employee: null,
    severity: actionSeverity(action),
    timestamp: row.created_at,
    details: {
      fields: [],
      module: action.includes('login') || action.includes('logged in')
        ? 'Authentication'
        : 'System',
      // Raw stored columns.
      source: 'system_log',
      recordId: row.system_log_id,
      action,
      detail: row.description || null,
      personnelId: null,
    },
  };
}

// GET /activity-logs — merged, newest-first feed for the History page.
exports.getActivityLogs = async (req, res) => {
  try {
    const [auditRows, systemRows] = await Promise.all([
      pool.query(
        `SELECT a.audit_log_id, a.personnel_id, a.category, a.old_value, a.new_value,
                a.action, a.performed_by, a.created_at,
                CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name) AS employee_name
         FROM audit_log a
         LEFT JOIN personnel p ON p.personnel_id = a.personnel_id
         ORDER BY a.audit_log_id DESC
         LIMIT ${RECENT_LIMIT}`
      ),
      pool.query(
        `SELECT system_log_id, performed_by, action, description, created_at
         FROM system_log
         ORDER BY system_log_id DESC
         LIMIT ${RECENT_LIMIT}`
      ),
    ]);

    const events = [
      ...auditRows[0].map(mapAuditRow),
      ...systemRows[0].map(mapSystemRow),
    ]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, RECENT_LIMIT);

    log.info('list_activity_logs', { employeeEvents: auditRows[0].length, systemEvents: systemRows[0].length });
    res.json({ events });
  } catch (err) {
    log.error('list_activity_logs_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the history request. Please try again.' });
  }
};

// Client-reported events are limited to what the server cannot observe itself.
// Attribution always comes from the session, never from the request — otherwise
// any signed-in caller could write arbitrary history entries in someone else's
// name. A new client event needs an explicit entry here (and a reason why the
// backend cannot log it directly).
const CLIENT_REPORTED_ACTIONS = new Set(['user logged in']);

// POST /system-logs — records one of the allow-listed client events above.
// Body: { action, description? }; the actor is the signed-in user.
exports.createSystemLog = async (req, res) => {
  try {
    const { action, description } = req.body || {};
    const actionText = String(action || '').trim();
    if (!actionText) {
      return res.status(400).json({ error: 'action is required' });
    }
    if (!CLIENT_REPORTED_ACTIONS.has(actionText.toLowerCase())) {
      return res.status(400).json({ error: 'This event cannot be recorded by the client.' });
    }
    const actor = resolveAuditActor(req.user);
    const [result] = await pool.query(
      'INSERT INTO system_log (performed_by, action, description) VALUES (?, ?, ?)',
      [actor, actionText.slice(0, 100), String(description || '').slice(0, 255)]
    );
    log.info('create_system_log', { systemLogId: result.insertId, action: actionText, actor });
    res.status(201).json({ message: 'System log recorded', systemLogId: result.insertId });
  } catch (err) {
    log.error('create_system_log_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the history request. Please try again.' });
  }
};

// ── CLEANUP: PREVIEW ───────────────────────────────────────────────────────
exports.previewHistoryCleanup = async (req, res) => {
  try {
    const scope = sanitizeScope(req.body);
    if (!scope) return res.status(400).json({ error: 'Invalid scope' });

    let count = 0;
    const samples = [];
    let summary;

    if (scope === 'all') {
      const [a] = await pool.query('SELECT COUNT(*) AS c FROM audit_log');
      const [s] = await pool.query('SELECT COUNT(*) AS c FROM system_log');
      count = (a[0].c || 0) + (s[0].c || 0);
      // get up to 5 samples (most recent in combined set? just pick a few from each)
      const [a2] = await pool.query(
        `SELECT action, created_at FROM audit_log ORDER BY created_at DESC LIMIT 3`
      );
      const [s2] = await pool.query(
        `SELECT action, created_at FROM system_log ORDER BY created_at DESC LIMIT 2`
      );
      [...a2, ...s2].forEach(r => {
        const t = titleFromAction(r.action || '');
        if (samples.length < 5 && !samples.includes(t)) samples.push(t);
      });
      summary = count === 0 ? 'No history logs to delete' : 'All audit and system logs';
    } else if (scope === 'older_than') {
      const days = Number(req.body?.days);
      if (!Number.isInteger(days) || days < 1) {
        return res.status(400).json({ error: 'days must be >= 1' });
      }
      const [a] = await pool.query(
        'SELECT COUNT(*) AS c FROM audit_log WHERE created_at < (NOW() - INTERVAL ? DAY)',
        [days]
      );
      const [s] = await pool.query(
        'SELECT COUNT(*) AS c FROM system_log WHERE created_at < (NOW() - INTERVAL ? DAY)',
        [days]
      );
      count = (a[0].c || 0) + (s[0].c || 0);
      const [a2] = await pool.query(
        'SELECT action, created_at FROM audit_log WHERE created_at < (NOW() - INTERVAL ? DAY) ORDER BY created_at DESC LIMIT 3',
        [days]
      );
      const [s2] = await pool.query(
        'SELECT action, created_at FROM system_log WHERE created_at < (NOW() - INTERVAL ? DAY) ORDER BY created_at DESC LIMIT 2',
        [days]
      );
      [...a2, ...s2].forEach(r => {
        const t = titleFromAction(r.action || '');
        if (samples.length < 5 && !samples.includes(t)) samples.push(t);
      });
      summary = count === 0 ? 'No matching history logs' : `Logs older than ${days} days`;
    } else if (scope === 'before') {
      const before = normalizeBeforeDate(req.body?.before);
      if (!before) return res.status(400).json({ error: 'Enter a valid before date (YYYY-MM-DD).' });
      const [a] = await pool.query(
        'SELECT COUNT(*) AS c FROM audit_log WHERE DATE(created_at) < ?',
        [before]
      );
      const [s] = await pool.query(
        'SELECT COUNT(*) AS c FROM system_log WHERE DATE(created_at) < ?',
        [before]
      );
      count = (a[0].c || 0) + (s[0].c || 0);
      const [a2] = await pool.query(
        'SELECT action, created_at FROM audit_log WHERE DATE(created_at) < ? ORDER BY created_at DESC LIMIT 3',
        [before]
      );
      const [s2] = await pool.query(
        'SELECT action, created_at FROM system_log WHERE DATE(created_at) < ? ORDER BY created_at DESC LIMIT 2',
        [before]
      );
      [...a2, ...s2].forEach(r => {
        const t = titleFromAction(r.action || '');
        if (samples.length < 5 && !samples.includes(t)) samples.push(t);
      });
      summary = count === 0 ? 'No matching history logs' : `Logs before ${before}`;
    }

    res.json({
      count,
      summary: summary || scopeSummary({ scope, days: req.body?.days, before: req.body?.before }),
      samples,
    });
  } catch (err) {
    log.error('preview_history_cleanup_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not complete the history request. Please try again.' });
  }
};

// ── CLEANUP: PURGE ─────────────────────────────────────────────────────────
exports.purgeHistory = async (req, res) => {
  try {
    const scope = sanitizeScope(req.body);
    if (!scope) return res.status(400).json({ error: 'Invalid scope' });

    // Validate every scope BEFORE opening the transaction.
    let whereClause = '';
    let whereParams = [];
    if (scope === 'older_than') {
      const days = Number(req.body?.days);
      if (!Number.isInteger(days) || days < 1) {
        return res.status(400).json({ error: 'days must be >= 1' });
      }
      whereClause = 'WHERE created_at < (NOW() - INTERVAL ? DAY)';
      whereParams = [days];
    } else if (scope === 'before') {
      const before = normalizeBeforeDate(req.body?.before);
      if (!before) return res.status(400).json({ error: 'Enter a valid before date (YYYY-MM-DD).' });
      whereClause = 'WHERE DATE(created_at) < ?';
      whereParams = [before];
    }

    const actor = resolveAuditActor(req.user);
    let purged = 0;

    // Both deletes and the cleanup record commit together: the old version
    // could delete audit_log and then fail on system_log, leaving a partial
    // purge, and wrote the "who cleaned up" row best-effort afterwards.
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [r1] = await connection.query(`DELETE FROM audit_log ${whereClause}`, whereParams);
      const [r2] = await connection.query(`DELETE FROM system_log ${whereClause}`, whereParams);
      purged = (r1.affectedRows || 0) + (r2.affectedRows || 0);
      await connection.query(
        'INSERT INTO system_log (performed_by, action, description) VALUES (?, ?, ?)',
        [
          String(actor).slice(0, 150),
          'cleaned up history logs',
          `Deleted ${purged} history log${purged === 1 ? '' : 's'} (${scope})`,
        ]
      );
      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }

    log.info('purge_history', { scope, purged, actor });
    res.json({ message: 'History logs cleaned up', purged });
  } catch (err) {
    log.error('purge_history_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not clean up the history logs.' });
  }
};
