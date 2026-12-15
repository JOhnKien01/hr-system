const { pool } = require('../config/db');

// Migration: app_state table.
//
// Small installation-wide key/value store for flags that are not tied to a
// user or a business record. First user: restore_prompt_dismissed, set when an
// administrator chooses "Start fresh" on the one-time restore prompt.
//
// Idempotent: CREATE TABLE IF NOT EXISTS.

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: app_state table...');

    await conn.query(
      `CREATE TABLE IF NOT EXISTS app_state (
        state_key VARCHAR(64) NOT NULL,
        state_value VARCHAR(255) NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (state_key)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    console.log('Table app_state is present.');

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
