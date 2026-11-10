const { pool } = require('../config/db');

// Migration: end-of-service (separation) details for official employment.
//
//   service_record_separation  one row per official_employment (UNIQUE FK):
//                              separation_date, separation_reason, remarks.
//
// Kept separate from service_record on purpose: service_record.separation_cause
// closes an individual appointment row, while this stores the employee's final
// end-of-service narrative (date + reason + remarks) that must never be
// merged into (or overwritten by) an appointment row.
//
// Idempotent: checks information_schema before creating the table.

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: service record separation details...');

    if (await tableExists(conn, 'service_record_separation')) {
      console.log('Table service_record_separation already exists — skipped.');
    } else {
      await conn.query(
        `CREATE TABLE service_record_separation (
          separation_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          official_employment_id INT NOT NULL,
          separation_date DATE NULL,
          separation_reason VARCHAR(255) NULL,
          remarks TEXT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY uq_service_record_separation_employment (official_employment_id),
          CONSTRAINT fk_service_record_separation_employment
            FOREIGN KEY (official_employment_id)
            REFERENCES official_employment (official_employment_id)
            ON DELETE CASCADE
        ) ENGINE=InnoDB`
      );
      console.log('Table service_record_separation created.');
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
