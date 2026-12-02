// backend/migrations/migrate_leave_ledger_void.js
//
// Lets a leave-ledger entry be removed from the ledger without losing its
// history. The row stays in employee_leave_ledger (so the audit trail and the
// ledger id survive), but a voided row is excluded from every balance sum and
// from the ledger view. This mirrors the service-record void pattern.
//
//   voided_at    when the entry was deleted (NULL while live)
//   voided_by    the actor recorded by resolveAuditActor()
//   void_reason  the required reason shown in the entry's history
//
// Idempotent. Run from backend/: node migrations/migrate_leave_ledger_void.js

const pool = require('../config/db').pool;

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].n > 0;
}

(async () => {
  try {
    if (!(await columnExists('employee_leave_ledger', 'voided_at'))) {
      await pool.query(`
        ALTER TABLE employee_leave_ledger
          ADD COLUMN voided_at DATETIME NULL AFTER updated_at
      `);
      console.log('employee_leave_ledger.voided_at added.');
    }

    if (!(await columnExists('employee_leave_ledger', 'voided_by'))) {
      await pool.query(`
        ALTER TABLE employee_leave_ledger
          ADD COLUMN voided_by VARCHAR(150) NULL AFTER voided_at
      `);
      console.log('employee_leave_ledger.voided_by added.');
    }

    if (!(await columnExists('employee_leave_ledger', 'void_reason'))) {
      await pool.query(`
        ALTER TABLE employee_leave_ledger
          ADD COLUMN void_reason VARCHAR(255) NULL AFTER voided_by
      `);
      console.log('employee_leave_ledger.void_reason added.');
    }

    console.log('Leave ledger void migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
