// backend/migrations/migrate_leave_ledger_period.js
//
// Stores the covered period behind an automatically computed leave credit.
// A ledger row can now say WHICH days it covers, how many of them were present,
// the exact Table III credit looked up from those days, and how the days were
// confirmed. Rows without a covered period (every existing row and any manual
// entry) keep NULL in all five columns, so historical credits are untouched.
//
//   period_start           first day of the covered period (inclusive)
//   period_end             last day of the covered period (inclusive)
//   days_present           confirmed days present, 0.00–30.00 in 0.50 steps
//   table_iii_credit       exact Table III value for those days (VL only)
//   attendance_reference   how the days present were confirmed
//
// Idempotent. Run from backend/: node migrations/migrate_leave_ledger_period.js

const pool = require('../config/db').pool;

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].n > 0;
}

async function addColumn(column, definition) {
  if (await columnExists('employee_leave_ledger', column)) return;
  await pool.query(
    `ALTER TABLE employee_leave_ledger ADD COLUMN ${column} ${definition} AFTER others_days`
  );
  console.log(`employee_leave_ledger.${column} added.`);
}

async function indexExists(indexName) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employee_leave_ledger'
        AND INDEX_NAME = ?`,
    [indexName]
  );
  return rows[0].n > 0;
}

async function addIndex() {
  if (await indexExists('idx_leave_ledger_covered_period')) return;
  await pool.query(`
    ALTER TABLE employee_leave_ledger
      ADD KEY idx_leave_ledger_covered_period (leave_account_id, period_start, period_end)
  `);
  console.log('employee_leave_ledger covered-period index added.');
}

(async () => {
  try {
    await addColumn('period_start', 'DATE NULL');
    await addColumn('period_end', 'DATE NULL');
    await addColumn('days_present', 'DECIMAL(5,2) NULL');
    await addColumn('table_iii_credit', 'DECIMAL(10,3) NULL');
    await addColumn('attendance_reference', 'VARCHAR(150) NULL');
    await addIndex();
    console.log('Leave ledger covered-period migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
