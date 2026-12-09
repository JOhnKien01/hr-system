// Migration: the PARTICULARS "Others" cell becomes free text.
//
// `employee_leave_ledger.others_days` used to be DECIMAL(10,3), so the ledger
// could only hold a number there. The office records remarks as well ("N/A",
// "Field work", "1 day"), so the column becomes VARCHAR: a number, letters or a
// combination are stored exactly as typed, and a blank cell stays NULL.
//
// The column is descriptive only and is not read by any balance or consumed by
// an annual entitlement, so no calculation changes.
//
// Existing rows keep their values: MySQL converts the stored number to its text
// form, so no historical leave record is rewritten or removed.
//
// Idempotent: the current column type is checked in information_schema first.
//
// Run from backend/:  node migrations/migrate_leave_ledger_others_text.js

const { pool } = require('../config/db');

const TABLE = 'employee_leave_ledger';
const COLUMN = 'others_days';

async function columnType(conn) {
  const [rows] = await conn.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [TABLE, COLUMN]
  );
  return rows[0]?.COLUMN_TYPE || null;
}

(async () => {
  const conn = await pool.getConnection();
  try {
    const type = await columnType(conn);
    if (!type) {
      throw new Error(
        `${TABLE}.${COLUMN} does not exist - run migrate_leave_ledger_particulars.js first.`
      );
    }

    if (String(type).toLowerCase().startsWith('varchar')) {
      console.log(`${TABLE}.${COLUMN} is already text - skipped.`);
    } else {
      await conn.query(
        `ALTER TABLE ${TABLE}
           MODIFY COLUMN ${COLUMN} VARCHAR(120) NULL DEFAULT NULL
           COMMENT 'Others (free text, descriptive only)'`
      );
      console.log(`${TABLE}.${COLUMN} is now VARCHAR(120) NULL.`);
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
