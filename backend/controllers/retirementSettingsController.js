const pool = require('../config/db').pool;
const { createLogger, formatError } = require('../utils/logger');
const { loadRetirementSettings } = require('../utils/retirementSettings');
const { resolveAuditActor } = require('../utils/auditActor');
const { logSystemEvent } = require('../utils/auditLogger');

const log = createLogger('retirement_settings');

function validate(body) {
  const errors = {};
  const enabled = body.enabled;
  if (enabled !== undefined && typeof enabled !== 'boolean' && enabled !== 0 && enabled !== 1 && enabled !== '0' && enabled !== '1' && enabled !== 'true' && enabled !== 'false') {
    errors.enabled = 'enabled must be a boolean.';
  }
  const grace = body.grace_period_days;
  if (grace !== undefined) {
    const n = Number(grace);
    if (!Number.isInteger(n) || n < 0 || n > 365) {
      errors.grace_period_days = 'Grace period must be a whole number between 0 and 365.';
    }
  }
  const time = body.execution_time;
  if (time !== undefined) {
    if (!/^\d{2}:\d{2}$/.test(String(time))) {
      errors.execution_time = 'Execution time must be in HH:MM format.';
    } else {
      const [h, m] = String(time).split(':').map(Number);
      if (h < 0 || h > 23 || m < 0 || m > 59) {
        errors.execution_time = 'Execution time must be a valid time.';
      }
    }
  }
  const tz = body.timezone;
  if (tz !== undefined && (typeof tz !== 'string' || !tz.trim())) {
    errors.timezone = 'Time zone is required.';
  }
  return errors;
}

exports.getRetirementSettings = async (req, res) => {
  try {
    const settings = await loadRetirementSettings(pool);
    const [rows] = await pool.query('SELECT updated_at, updated_by FROM retirement_settings WHERE id = 1');
    const meta = rows[0] || {};
    res.json({
      ...settings,
      updated_at: meta.updated_at || null,
      updated_by: meta.updated_by || null,
    });
  } catch (err) {
    log.error('get_retirement_settings_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not load retirement settings.' });
  }
};

exports.updateRetirementSettings = async (req, res) => {
  const errors = validate(req.body || {});
  if (Object.keys(errors).length) {
    return res.status(400).json({ error: Object.values(errors)[0], fields: errors });
  }
  const b = req.body || {};
  const enabled = b.enabled === undefined ? undefined : (b.enabled === true || b.enabled === 'true' || b.enabled === 1 || b.enabled === '1');
  const grace = b.grace_period_days === undefined ? undefined : Number(b.grace_period_days);
  const time = b.execution_time === undefined ? undefined : String(b.execution_time).trim();
  const tz = b.timezone === undefined ? undefined : String(b.timezone).trim();
  const actor = resolveAuditActor(req.user);

  try {
    await pool.query(
      `INSERT INTO retirement_settings (id, enabled, grace_period_days, execution_time, timezone, updated_by)
       VALUES (1, COALESCE(?, 1), COALESCE(?, 0), COALESCE(?, '00:00'), COALESCE(?, 'Asia/Manila'), ?)
       ON DUPLICATE KEY UPDATE
         enabled = COALESCE(?, enabled),
         grace_period_days = COALESCE(?, grace_period_days),
         execution_time = COALESCE(?, execution_time),
         timezone = COALESCE(?, timezone),
         updated_by = ?`,
      [
        enabled === undefined ? null : (enabled ? 1 : 0),
        grace === undefined ? null : grace,
        time === undefined ? null : time,
        tz === undefined ? null : tz,
        actor,
        enabled === undefined ? null : (enabled ? 1 : 0),
        grace === undefined ? null : grace,
        time === undefined ? null : time,
        tz === undefined ? null : tz,
        actor,
      ]
    );
    const [rows] = await pool.query('SELECT enabled, grace_period_days, execution_time, timezone, updated_at, updated_by FROM retirement_settings WHERE id = 1');
    const r = rows[0];
    log.info('retirement_settings_updated', { actor, enabled: r.enabled, grace: r.grace_period_days });
    await logSystemEvent({
      action: 'retirement settings updated',
      description: 'Updated retirement automation settings.',
      actor,
    });
    res.json({
      enabled: Boolean(r.enabled),
      grace_period_days: Number(r.grace_period_days),
      execution_time: r.execution_time,
      timezone: r.timezone,
      updated_at: r.updated_at,
      updated_by: r.updated_by,
    });
  } catch (err) {
    log.error('update_retirement_settings_failed', { error: formatError(err) });
    res.status(500).json({ error: 'Could not save retirement settings.' });
  }
};
