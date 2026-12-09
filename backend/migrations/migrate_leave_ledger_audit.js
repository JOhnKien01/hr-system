// Migration: audited trail for leave-ledger line edits.
//
// A manual leave-ledger line can be corrected in place (a typo in the
// particulars, a wrong number of days). The row keeps its identity and the
// previous values are preserved in this audit table, mirroring
// service_record_audit.
//
// Idempotent: checks information_schema before creating the table.

const { pool } = require('../config/db');

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

(async () => {
  const conn = await pool.getConnection();
  try {
    if (await tableExists(conn, 'employee_leave_ledger_audit')) {
      console.log('Table employee_leave_ledger_audit already exists - skipped.');
    } else {
      await conn.query(`
        CREATE TABLE employee_leave_ledger_audit (
          audit_id INT NOT NULL AUTO_INCREMENT,
          leave_ledger_id INT NOT NULL,
          personnel_id INT NOT NULL,
          action VARCHAR(20) NOT NULL,
          old_values JSON NULL,
          new_values JSON NULL,
          reason VARCHAR(255) NOT NULL,
          performed_by VARCHAR(150) NOT NULL DEFAULT 'System',
          performed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (audit_id),
          KEY idx_leave_audit_ledger (leave_ledger_id),
          KEY idx_leave_audit_personnel (personnel_id),
          KEY idx_leave_audit_performed_at (performed_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Table employee_leave_ledger_audit created.');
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
