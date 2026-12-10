const { pool } = require('../config/db');

// Migration: export_settings — single-row configuration for the auto-filled
// signatory values on exported documents (Service Record, Leave Record and
// certificates). The exports prefill these values but stay editable, so this
// is only a starting point, never a lock.
//
// Idempotent: CREATE TABLE IF NOT EXISTS + INSERT ... ON DUPLICATE KEY UPDATE
// (only seeds defaults when the row is missing).

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: export_settings...');

    await conn.query(
      `CREATE TABLE IF NOT EXISTS export_settings (
        id TINYINT NOT NULL PRIMARY KEY,
        service_record_signatory_name VARCHAR(255) NOT NULL DEFAULT 'AIRA TERRESSA V. BATAC',
        service_record_signatory_position VARCHAR(255) NOT NULL DEFAULT 'OIC Chief, Human Resource Management Section',
        certificate_signatory_name VARCHAR(255) NOT NULL DEFAULT 'CECILIO D. GALLARDO',
        certificate_signatory_position VARCHAR(255) NOT NULL DEFAULT 'Chief, Human Resources Management Section',
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        updated_by VARCHAR(255) NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );
    console.log('Table export_settings ready.');

    await conn.query(
      `INSERT INTO export_settings (id) VALUES (1)
       ON DUPLICATE KEY UPDATE id = id`
    );
    console.log('Default export settings seeded.');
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
