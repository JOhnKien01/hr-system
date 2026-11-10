const { pool } = require('../config/db');

// Migration: drop the unused additional-remarks column.
//
// The end-of-service section keeps ONE separation remark (the reason), so
// service_record_separation.remarks is no longer written or read. Dropping
// the column keeps the schema free of dead storage.
//
// Idempotent: checks information_schema before dropping the column.

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: drop service_record_separation.remarks...');

    if (await columnExists(conn, 'service_record_separation', 'remarks')) {
      await conn.query('ALTER TABLE service_record_separation DROP COLUMN remarks');
      console.log('Column service_record_separation.remarks dropped.');
    } else {
      console.log('Column service_record_separation.remarks already gone — skipped.');
    }

    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    process.exit();
  }
}

migrate();
