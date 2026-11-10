const { pool } = require('../config/db');

// Migration: service-record corrections and voiding.
//
//   service_record.voided_at    NULL = active row; set when an entry is voided
//   service_record.voided_by    account that voided it
//   service_record.void_reason  why it was voided (shown in the audit trail)
//
//   service_record_audit        immutable correction/void trail:
//                               old_values / new_values JSON, reason,
//                               performed_by, performed_at.
//
// Service records are no longer physically deleted through the API: deleting
// an erroneous or duplicate entry voids it (the row and its history stay).
//
// Idempotent: checks information_schema before adding each column/table.

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function addColumn(conn, table, column, definition) {
  if (await columnExists(conn, table, column)) {
    console.log(`Column ${table}.${column} already exists — skipped.`);
    return;
  }
  await conn.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  console.log(`Column ${table}.${column} added.`);
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: service record corrections...');

    await addColumn(conn, 'service_record', 'voided_at', 'DATETIME NULL DEFAULT NULL');
    await addColumn(conn, 'service_record', 'voided_by', 'VARCHAR(150) NULL DEFAULT NULL');
    await addColumn(conn, 'service_record', 'void_reason', 'VARCHAR(255) NULL DEFAULT NULL');

    if (await tableExists(conn, 'service_record_audit')) {
      console.log('Table service_record_audit already exists — skipped.');
    } else {
      await conn.query(`
        CREATE TABLE service_record_audit (
          audit_id INT NOT NULL AUTO_INCREMENT,
          service_record_id INT NOT NULL,
          personnel_id INT NOT NULL,
          action VARCHAR(20) NOT NULL,
          old_values JSON NULL,
          new_values JSON NULL,
          reason VARCHAR(255) NOT NULL,
          performed_by VARCHAR(150) NOT NULL DEFAULT 'System',
          performed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (audit_id),
          KEY idx_sr_audit_record (service_record_id),
          KEY idx_sr_audit_personnel (personnel_id),
          KEY idx_sr_audit_performed_at (performed_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Table service_record_audit created.');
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
