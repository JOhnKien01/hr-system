// Migration: configurable annual leave entitlements.
//
// The Annual Leave Overview needs a yearly allowance for leave categories that
// have no ledger account of their own (FL/ML, SPL, Wellness). The values are
// maintained in Settings and start at 0 - nothing is invented here.
//
// `days_column` maps a category to the ledger column its used days are read
// from; it is whitelisted in utils/leaveEntitlements.js before use.
//
// Idempotent: CREATE TABLE IF NOT EXISTS, and the seed only fills a missing
// row (an existing annual_days value is never overwritten).
//
// Run from backend/:  node migrations/migrate_leave_entitlements.js

const { pool } = require('../config/db');

const SEED = [
  ['FL_ML', 'FL/ML', 'vl_fl_days', 1],
  ['SPL', 'SPL', 'spl_days', 2],
  ['WL', 'Wellness Leave', 'wl_days', 3],
];

(async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS leave_type_entitlements (
        entitlement_id INT NOT NULL AUTO_INCREMENT,
        leave_code VARCHAR(20) NOT NULL,
        label VARCHAR(80) NOT NULL,
        days_column VARCHAR(32) NOT NULL,
        annual_days DECIMAL(10,3) NOT NULL DEFAULT 0,
        sort_order INT NOT NULL DEFAULT 0,
        updated_by VARCHAR(150) NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (entitlement_id),
        UNIQUE KEY uq_leave_entitlement_code (leave_code)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('Table leave_type_entitlements is ready.');

    for (const [code, label, column, order] of SEED) {
      await pool.query(
        `INSERT INTO leave_type_entitlements
           (leave_code, label, days_column, annual_days, sort_order)
         VALUES (?, ?, ?, 0, ?)
         ON DUPLICATE KEY UPDATE label = VALUES(label), days_column = VALUES(days_column)`,
        [code, label, column, order]
      );
    }
    console.log('Seeded FL/ML, SPL and Wellness Leave (0 days until configured).');
    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
