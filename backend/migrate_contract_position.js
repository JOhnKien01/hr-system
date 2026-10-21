const { pool } = require('./config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Migration: position/designation on Contract of Service records
//
// Contract rows live in contract_information (the dates + separation cause
// table). They had no way to record the role a contract holder was hired
// for, so the profile page and the Add Form had no Position field.
//
// This adds `position` to contract_information, mirroring how the Official
// side stores a role as `designation` on service_record.
//
// Idempotent: checks information_schema before altering.
// ─────────────────────────────────────────────────────────────────────────────

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: position on contract records...');

    if (!(await columnExists(conn, 'contract_information', 'position'))) {
      await conn.query(
        `ALTER TABLE contract_information
         ADD COLUMN position VARCHAR(255) DEFAULT NULL AFTER separation_cause`
      );
      console.log('Column contract_information.position added.');
    } else {
      console.log('Column contract_information.position already exists — skipped.');
    }

    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
  } finally {
    conn.release();
    process.exit();
  }
}

migrate();
