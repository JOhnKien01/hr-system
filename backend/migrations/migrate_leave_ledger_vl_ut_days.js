// Migration: add VL and UT day columns under PARTICULARS.
//
// The Vacation Leave PARTICULARS group gained two day counts beyond FL/ML:
//   - vl_days: Vacation Leave days
//   - ut_days: Undertime days
// They are informational only (never part of the balance formula) and are
// persisted so the Leave Record Details view can show them instead of "—".
//
// Idempotent: each column is added only when information_schema does not
// already list it.
//
// Run from backend/:  node migrations/migrate_leave_ledger_vl_ut_days.js

const { pool } = require('../config/db');

const COLUMNS = [
  ['vl_days', 'VL'],
  ['ut_days', 'UT'],
];

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

(async () => {
  const conn = await pool.getConnection();
  try {
    for (const [column, label] of COLUMNS) {
      if (await columnExists(conn, 'employee_leave_ledger', column)) {
        console.log(`Column ${column} already exists - skipped.`);
        continue;
      }
      await conn.query(
        `ALTER TABLE employee_leave_ledger
           ADD COLUMN ${column} DECIMAL(10,3) NULL
           COMMENT '${label} days (Particulars, informational)'`
      );
      console.log(`Column ${column} added.`);
    }
    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
})();
