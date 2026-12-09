const { pool } = require('../config/db');

// Migration: drop the Export Data Logs tables.
//
// The Export Data Logs feature was removed, so its dedicated tables
// (export_log and export_log_employee) are no longer needed. The shared
// system_log audit trail and certificate_history are untouched.
//
// Idempotent: checks information_schema before dropping each table.

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Dropping export_log tables (Export Data Logs removed)...');

    if (await tableExists(conn, 'export_log_employee')) {
      await conn.query('DROP TABLE export_log_employee');
      console.log('Table export_log_employee dropped.');
    } else {
      console.log('Table export_log_employee already absent - skipped.');
    }

    if (await tableExists(conn, 'export_log')) {
      await conn.query('DROP TABLE export_log');
      console.log('Table export_log dropped.');
    } else {
      console.log('Table export_log already absent - skipped.');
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
