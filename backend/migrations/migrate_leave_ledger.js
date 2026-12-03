// Create the employee leave ledger and backfill every existing plantilla
// employee. Idempotent: the tables use IF NOT EXISTS and the backfill only
// inserts missing accounts/accruals (UNIQUE keys make repeats no-ops).
//
// Run from backend/:  node migrations/migrate_leave_ledger.js

const pool = require('../config/db').pool;
const {
  ensureAllLeaveLedger,
  ensureAllLeaveAccounts,
  autoAccrualEnabled,
  currentPeriod,
} = require('../utils/leaveLedger');

async function createTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS employee_leave_accounts (
      leave_account_id INT NOT NULL AUTO_INCREMENT,
      personnel_id INT NOT NULL,
      leave_type ENUM('VL','SL') NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (leave_account_id),
      UNIQUE KEY uq_leave_account_personnel_type (personnel_id, leave_type),
      KEY idx_leave_account_personnel (personnel_id),
      CONSTRAINT fk_leave_account_personnel
        FOREIGN KEY (personnel_id) REFERENCES personnel (personnel_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS employee_leave_ledger (
      leave_ledger_id BIGINT NOT NULL AUTO_INCREMENT,
      leave_account_id INT NOT NULL,
      leave_type ENUM('VL','SL') NOT NULL,
      transaction_type ENUM('ACCRUAL','LEAVE_DEDUCTION','ADJUSTMENT') NOT NULL,
      entry_group_id CHAR(36) NOT NULL,
      period CHAR(7) NOT NULL,
      particulars VARCHAR(255) NOT NULL,
      earned DECIMAL(10,3) NOT NULL DEFAULT 0,
      absence_with_pay DECIMAL(10,3) NOT NULL DEFAULT 0,
      absence_without_pay DECIMAL(10,3) NOT NULL DEFAULT 0,
      date_taken DATE NULL,
      reference_number VARCHAR(100) NULL,
      corrects_ledger_id BIGINT NULL,
      created_by VARCHAR(150) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      accrual_period CHAR(7)
        GENERATED ALWAYS AS (
          CASE WHEN transaction_type = 'ACCRUAL' THEN period ELSE NULL END
        ) STORED,
      PRIMARY KEY (leave_ledger_id),
      UNIQUE KEY uq_leave_ledger_accrual (leave_account_id, accrual_period),
      KEY idx_leave_ledger_account_period (leave_account_id, period),
      KEY idx_leave_ledger_group (entry_group_id),
      KEY idx_leave_ledger_corrects (corrects_ledger_id),
      CONSTRAINT fk_leave_ledger_account
        FOREIGN KEY (leave_account_id)
        REFERENCES employee_leave_accounts (leave_account_id) ON DELETE CASCADE,
      CONSTRAINT fk_leave_ledger_corrects
        FOREIGN KEY (corrects_ledger_id)
        REFERENCES employee_leave_ledger (leave_ledger_id) ON DELETE SET NULL,
      CONSTRAINT chk_leave_ledger_nonnegative
        CHECK (absence_with_pay >= 0 AND absence_without_pay >= 0),
      CONSTRAINT chk_leave_ledger_period
        CHECK (period REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$')
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `);
}

(async () => {
  try {
    await createTables();
    // The ledger is a MANUAL system: this migration creates the accounts
    // (structure) but does NOT invent monthly credits. Accrual rows are only
    // written when the automatic sweep is enabled (LEAVE_AUTO_ACCRUAL) or
    // when someone posts them explicitly.
    const period = currentPeriod();
    if (autoAccrualEnabled()) {
      const result = await ensureAllLeaveLedger(pool, { throughPeriod: period });
      console.log(
        `Leave ledger ready for ${period}: ${result.employees} eligible employee(s), ` +
        `${result.accountsCreated} account(s) and ${result.accrualsCreated} accrual row(s) created.`
      );
      if (result.failed.length) {
        console.error('Failed employees:', result.failed);
        process.exitCode = 1;
      }
    } else {
      const accounts = await ensureAllLeaveAccounts(pool);
      console.log(
        `Leave ledger tables ready. ${accounts.accountsCreated} account(s) ensured for ` +
        `${accounts.employees} employee(s); no accrual rows created ` +
        '(automatic accrual is off - set LEAVE_AUTO_ACCRUAL=1 to enable it).'
      );
    }
  } catch (err) {
    console.error('Leave ledger migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
