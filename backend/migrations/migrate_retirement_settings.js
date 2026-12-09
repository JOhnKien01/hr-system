const { pool } = require('../config/db');

// Migration: retirement_settings — single-row configuration for the mandatory
// retirement auto-archive job. The job reads these values at the start of every
// sweep, so changes take effect on the next run without a restart.
//
// Idempotent: CREATE TABLE IF NOT EXISTS + INSERT ... ON DUPLICATE KEY UPDATE
// (only seeds defaults when the row is missing).

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: retirement_settings...');

    await conn.query(
      `CREATE TABLE IF NOT EXISTS retirement_settings (
        id TINYINT NOT NULL PRIMARY KEY,
        enabled TINYINT(1) NOT NULL DEFAULT 1,
        grace_period_days INT NOT NULL DEFAULT 0,
        execution_time VARCHAR(5) NOT NULL DEFAULT '00:00',
        timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Manila',
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        updated_by VARCHAR(255) NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );
    console.log('Table retirement_settings ready.');

    await conn.query(
      `INSERT INTO retirement_settings (id, enabled, grace_period_days, execution_time, timezone)
       VALUES (1, 1, 0, '00:00', 'Asia/Manila')
       ON DUPLICATE KEY UPDATE id = id`
    );
    console.log('Default retirement settings seeded.');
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
