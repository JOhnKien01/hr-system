// Migration: ABS UND W/O PAY becomes free text.
//
// `employee_leave_ledger.absence_without_pay` used to be DECIMAL(10,3), so the
// ledger form could only hold a number. The office records remarks there too
// ("LWOP", "N/A", "1 day"), so the column becomes VARCHAR: a number, letters or
// a combination are stored exactly as typed. The value is descriptive only - it
// has never been part of the balance formula (earned - absence_with_pay) - and
// a blank cell stays NULL instead of an invented 0.000.
//
// Existing rows keep their values: MySQL converts the stored number to its text
// form, so no historical leave record is rewritten or removed.
//
// Idempotent: the current column type is checked in information_schema first.
//
// Run from backend/:  node migrations/migrate_leave_ledger_absence_text.js

const { pool } = require('../config/db');

const TABLE = 'employee_leave_ledger';
const COLUMN = 'absence_without_pay';
const CHECK = 'chk_leave_ledger_nonnegative';

async function columnType(conn, column) {
  const [rows] = await conn.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [TABLE, column]
  );
  return rows[0]?.COLUMN_TYPE || null;
}

async function checkExists(conn, name) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ?
        AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'CHECK'`,
    [TABLE, name]
  );
  return rows[0].cnt > 0;
}

(async () => {
  const conn = await pool.getConnection();
  try {
    const type = await columnType(conn, COLUMN);
    if (!type) {
      throw new Error(
        `${TABLE}.${COLUMN} does not exist - run migrate_leave_ledger.js first.`
      );
    }

    if (String(type).toLowerCase().startsWith('varchar')) {
      console.log(`${TABLE}.${COLUMN} is already text - skipped.`);
    } else {
      // MySQL refuses to change a column a CHECK constraint references, so the
      // old constraint is dropped first and re-created against absence_with_pay
      // only (the column that still takes part in the balance).
      if (await checkExists(conn, CHECK)) {
        await conn.query(`ALTER TABLE ${TABLE} DROP CHECK ${CHECK}`);
        console.log(`Constraint ${CHECK} dropped.`);
      }
      await conn.query(
        `ALTER TABLE ${TABLE}
           MODIFY COLUMN ${COLUMN} VARCHAR(120) NULL DEFAULT NULL
           COMMENT 'ABS UND W/O PAY (free text, never part of the balance)'`
      );
      console.log(`${TABLE}.${COLUMN} is now VARCHAR(120) NULL.`);
      await conn.query(
        `ALTER TABLE ${TABLE} ADD CONSTRAINT ${CHECK} CHECK (absence_with_pay >= 0)`
      );
      console.log(`Constraint ${CHECK} re-added for absence_with_pay.`);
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
