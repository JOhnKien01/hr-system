// Migration: enforce exactly 12 TIN digits at the database level.
//
// personnel.tin_number is varchar(20): a 12-digit TIN fits with its display
// separators (15 characters). The app already validates, but a CHECK
// constraint is the last line of defense for every writer — scripts, imports
// and future code paths included.
//
// Constraint rules (match the app): NULL / empty stay allowed (TIN is
// optional); any other value must be exactly 12 digits once '-', ' ' and ','  // separators are stripped.
//
// Idempotent: checks information_schema before touching anything. Succeeds
// whether or not the server enforces CHECK constraints (MySQL >= 8.0.16
// enforces them; older versions parse and ignore them).
//
// Run with:  node migrate_tin_check.js

require('dotenv').config({ path: require('path').join(__dirname, '.env.local') });
const { pool } = require('./config/db');

const CONSTRAINT_NAME = 'chk_personnel_tin_digits';
const CHECK_SQL =
  "(tin_number IS NULL OR tin_number = '' OR REPLACE(REPLACE(REPLACE(tin_number, '-', ''), ' ', ''), ',', '') REGEXP '^[0-9]{12}$')";

(async () => {
  try {
    // Fails the migration outright if the data itself is no longer clean —
    // never add a constraint nobody can satisfy.
    const [bad] = await pool.query(
      `SELECT personnel_id, tin_number FROM personnel
       WHERE tin_number IS NOT NULL AND tin_number <> ''
         AND NOT ${CHECK_SQL}`
    );
    if (bad.length) {
      throw new Error(
        'Existing rows violate the 12-digit TIN rule: ' + JSON.stringify(bad) +
        ' — fix them before re-running this migration.'
      );
    }

    const [existing] = await pool.query(
      `SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'personnel'
         AND CONSTRAINT_NAME = ?`,
      [CONSTRAINT_NAME]
    );
    if (existing[0].n) {
      console.log('CHECK constraint already exists — skipped.');
      return;
    }
    const install = `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'personnel' AND COLUMN_NAME = 'tin_number'`;
    const [col] = await pool.query(install);
    if (!col[0].n) throw new Error('personnel.tin_number column does not exist');
    await pool.query(
      `ALTER TABLE personnel ADD CONSTRAINT ${CONSTRAINT_NAME} CHECK ${CHECK_SQL}`
    );
    console.log('CHECK constraint added on personnel.tin_number.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
