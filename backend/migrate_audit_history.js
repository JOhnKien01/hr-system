const { pool } = require('./config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Migration: certificate history + export audit trail
//
//   certificate_history — one row per successfully generated certificate
//   (COE / COS). The PDF itself is stored on disk under backend/storage/
//   certificates; only its metadata and stored filename live in the DB.
//
//   export_log — one row per successfully completed employee-data export.
//   export_log_employee — the employees each export actually covered, so an
//   export of N records can be traced back from every included employee.
//
// Audit rows are insert-only: there is no update/delete endpoint for them.
// Employee links use ON DELETE SET NULL and a name snapshot, so purging an
// employee can never erase the audit trail of what was issued/exported.
//
// Idempotent: checks information_schema before creating each table.
// ─────────────────────────────────────────────────────────────────────────────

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
    console.log('Starting migration: certificate history and export audit tables...');

    if (!(await tableExists(conn, 'certificate_history'))) {
      await conn.query(`
        CREATE TABLE certificate_history (
          certificate_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          personnel_id INT NULL DEFAULT NULL,
          employee_name VARCHAR(200) NOT NULL,
          certificate_type VARCHAR(60) NOT NULL,
          reference_number VARCHAR(60) NOT NULL,
          generated_by VARCHAR(150) NOT NULL,
          generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          file_format VARCHAR(10) NOT NULL DEFAULT 'PDF',
          file_name VARCHAR(255) NOT NULL,
          stored_name VARCHAR(160) NOT NULL,
          file_size INT UNSIGNED NOT NULL DEFAULT 0,
          file_sha256 CHAR(64) NOT NULL,
          request_key VARCHAR(80) NULL DEFAULT NULL,
          metadata JSON NULL,
          PRIMARY KEY (certificate_id),
          UNIQUE KEY uq_certificate_reference (reference_number),
          UNIQUE KEY uq_certificate_request (request_key),
          KEY idx_certificate_personnel (personnel_id, generated_at),
          CONSTRAINT fk_certificate_personnel
            FOREIGN KEY (personnel_id) REFERENCES personnel (personnel_id)
            ON DELETE SET NULL
        ) ENGINE=InnoDB
      `);
      console.log('Table certificate_history created.');
    } else {
      console.log('Table certificate_history already exists — skipped.');
    }

    if (!(await tableExists(conn, 'export_log'))) {
      await conn.query(`
        CREATE TABLE export_log (
          export_log_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          export_type VARCHAR(100) NOT NULL,
          export_format VARCHAR(10) NOT NULL,
          exported_by VARCHAR(150) NOT NULL,
          exported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          employee_count INT UNSIGNED NOT NULL DEFAULT 0,
          data_included VARCHAR(1000) NULL DEFAULT NULL,
          file_name VARCHAR(255) NULL DEFAULT NULL,
          stored_name VARCHAR(160) NULL DEFAULT NULL,
          file_size INT UNSIGNED NULL DEFAULT NULL,
          file_sha256 CHAR(64) NULL DEFAULT NULL,
          file_retained TINYINT(1) NOT NULL DEFAULT 0,
          status ENUM('success','failed') NOT NULL DEFAULT 'success',
          request_key VARCHAR(80) NULL DEFAULT NULL,
          PRIMARY KEY (export_log_id),
          UNIQUE KEY uq_export_request (request_key),
          KEY idx_export_exported_at (exported_at),
          KEY idx_export_type (export_type)
        ) ENGINE=InnoDB
      `);
      console.log('Table export_log created.');
    } else {
      console.log('Table export_log already exists — skipped.');
    }

    if (!(await tableExists(conn, 'export_log_employee'))) {
      await conn.query(`
        CREATE TABLE export_log_employee (
          export_log_employee_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          export_log_id INT UNSIGNED NOT NULL,
          personnel_id INT NULL DEFAULT NULL,
          employee_name VARCHAR(200) NOT NULL,
          plantilla_item_no VARCHAR(60) NULL DEFAULT NULL,
          PRIMARY KEY (export_log_employee_id),
          KEY idx_export_log_employee_log (export_log_id),
          KEY idx_export_log_employee_personnel (personnel_id),
          CONSTRAINT fk_export_log_employee_log
            FOREIGN KEY (export_log_id) REFERENCES export_log (export_log_id)
            ON DELETE CASCADE,
          CONSTRAINT fk_export_log_employee_personnel
            FOREIGN KEY (personnel_id) REFERENCES personnel (personnel_id)
            ON DELETE SET NULL
        ) ENGINE=InnoDB
      `);
      console.log('Table export_log_employee created.');
    } else {
      console.log('Table export_log_employee already exists — skipped.');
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
