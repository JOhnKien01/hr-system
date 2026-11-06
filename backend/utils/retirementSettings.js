const pool = require('../config/db').pool;

const DEFAULTS = {
  enabled: true,
  grace_period_days: 0,
  execution_time: '00:00',
  timezone: 'Asia/Manila',
};

// Shared loader used by both the HTTP controller and the retirement job, so
// they never disagree on the current configuration.
async function loadRetirementSettings(db = pool) {
  try {
    const [rows] = await db.query(
      'SELECT enabled, grace_period_days, execution_time, timezone FROM retirement_settings WHERE id = 1'
    );
    if (!rows.length) return { ...DEFAULTS };
    const r = rows[0];
    return {
      enabled: Boolean(r.enabled),
      grace_period_days: Number(r.grace_period_days),
      execution_time: r.execution_time,
      timezone: r.timezone,
    };
  } catch (err) {
    // Table missing or query failed — fall back to safe defaults so the job
    // keeps running (opt-in: disabled by env? no, defaults enabled).
    return { ...DEFAULTS };
  }
}

module.exports = { loadRetirementSettings, DEFAULTS };
