'use strict';

const pool = require('../config/db').pool;

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0;
}

async function run() {
  const table = 'employee_leave_ledger';
  if (!(await columnExists(table, 'particular_dates'))) {
    await pool.query(
      `ALTER TABLE ${table} ADD COLUMN particular_dates JSON NULL AFTER attendance_reference`
    );
    console.log('Added particular_dates column.');
  } else {
    console.log('particular_dates column already exists; skipping.');
  }
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
