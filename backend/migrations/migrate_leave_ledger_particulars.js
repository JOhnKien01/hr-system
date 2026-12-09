// Migration: leave-type day columns under PARTICULARS.
//
// The ledger's PARTICULARS block is split into VL/FL, SL, SPL, WL and Others.
// These five numbers describe the leave types an entry covers. They are
// informational only: the VL/SL balances are still computed from
// earned - absence_with_pay and are never derived from these columns.
//
// Idempotent: each column is added only when information_schema does not
// already list it.
//
// Run from backend/:  node migrations/migrate_leave_ledger_particulars.js

const { pool } = require('../config/db');

const COLUMNS = [
  ['vl_fl_days', 'VL/FL'],
  ['sl_days', 'SL'],
  ['spl_days', 'SPL'],
  ['wl_days', 'WL'],
  ['others_days', 'Others'],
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
