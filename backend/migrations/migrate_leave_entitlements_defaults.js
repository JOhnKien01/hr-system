// Migration: seed the annual leave entitlements the office allocates.
//
// Wellness Leave (5 days), Special Privilege Leave (3 days) and FL/ML (5 days)
// are the annual allowances shown in the Annual Leave Overview. The rows already
// exist (created by migrate_leave_entitlements.js with 0 days so nothing was
// invented); this seed fills the default ONLY where the allowance is still 0, so
// a value already configured in Settings is never overwritten.
//
// FL/ML has no account of its own: its days are deducted from Vacation Leave
// through the ledger's VL absence. The allowance here is only the tracking
// figure for the overview, so the deduction never happens twice.
//
// Idempotent: the UPDATE matches nothing once a value is set.
//
// Run from backend/:  node migrations/migrate_leave_entitlements_defaults.js

const { pool } = require('../config/db');

const DEFAULTS = [
  ['FL_ML', 5],
  ['SPL', 3],
  ['WL', 5],
];

(async () => {
  try {
    for (const [code, days] of DEFAULTS) {
      const [result] = await pool.query(
        `UPDATE leave_type_entitlements
            SET annual_days = ?
          WHERE leave_code = ? AND annual_days = 0`,
        [days, code]
      );
      console.log(
        `${code}: ${result.affectedRows ? `${days} days seeded` : 'already configured - skipped'}.`
      );
    }
    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
