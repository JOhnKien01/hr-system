// backend/scripts/seedLeaveLedgerLoad.js
//
// Creates a load-test employee with a long service record and accrues the leave
// ledger across many years, so you can see what a high-volume ledger looks like
// (year selector, per-year rows, balances) and exercise the UI/API.
//
// The created employee is tagged with first_name '__leave_load_test__' so it
// can be removed later with --cleanup. It does NOT touch existing data.
//
// Usage:
//   node scripts/seedLeaveLedgerLoad.js                       # seed (hire 2010-01-15, through current month)
//   node scripts/seedLeaveLedgerLoad.js --hire 2005-03-10     # custom hire date
//   node scripts/seedLeaveLedgerLoad.js --through 2024-12     # accrue only up to that period
//   node scripts/seedLeaveLedgerLoad.js --cleanup --yes       # remove ALL load-test employees + their data
//
// Run from backend/.

const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local'), quiet: true });

const { pool } = require('../config/db');
const { ensureLeaveAccounts, ensureAccrualsForEmployee } = require('../utils/leaveLedger');

const MARKER = '__leave_load_test__';

const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(f);
const getArg = (name) => {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : null;
};

const CLEANUP = hasFlag('--cleanup');
const CONFIRM = hasFlag('--yes');
const HIRE = getArg('--hire') || '2010-01-15';
const THROUGH = getArg('--through') || null;

async function cleanup() {
  if (!CONFIRM) {
    console.log('[seedLeaveLedgerLoad] Cleanup requires --yes. Re-run with --cleanup --yes.');
    return;
  }
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query('SELECT personnel_id FROM personnel WHERE first_name = ?', [MARKER]);
    const ids = rows.map((r) => r.personnel_id);
    if (!ids.length) {
      console.log('[seedLeaveLedgerLoad] No load-test employees found.');
      return;
    }
    const ph = ids.map(() => '?').join(',');
    await conn.beginTransaction();
    await conn.query(`DELETE FROM audit_log WHERE personnel_id IN (${ph})`, ids);
    await conn.query(`DELETE FROM employee_leave_accounts WHERE personnel_id IN (${ph})`, ids);
    await conn.query(
      `DELETE sr FROM service_record sr JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id WHERE oe.personnel_id IN (${ph})`,
      ids
    );
    await conn.query(`DELETE FROM official_employment WHERE personnel_id IN (${ph})`, ids);
    await conn.query(`DELETE FROM personnel WHERE personnel_id IN (${ph})`, ids);
    await conn.commit();
    console.log(`[seedLeaveLedgerLoad] Removed ${ids.length} load-test employee(s) and their data.`);
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error('[seedLeaveLedgerLoad] Cleanup failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

async function seed() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [p] = await conn.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES (?, ?, 'Official')",
      [MARKER, 'Load Test']
    );
    const pid = p.insertId;
    const [oe] = await conn.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [pid]
    );
    const oeid = oe.insertId;
    await conn.query(
      "INSERT INTO service_record (official_employment_id, date_from, date_to, designation, leave_without_pay) VALUES (?, ?, NULL, 'Load Test Position', 'None')",
      [oeid, HIRE]
    );
    await conn.commit();

    await ensureLeaveAccounts(pool, pid);
    const result = await ensureAccrualsForEmployee(pool, pid, {
      throughPeriod: THROUGH || undefined,
    });
    console.log('[seedLeaveLedgerLoad] Created employee id:', pid);
    console.log('[seedLeaveLedgerLoad] Name: Load Test, __leave_load_test__ (marker)');
    console.log('[seedLeaveLedgerLoad] Hire date:', HIRE);
    console.log('[seedLeaveLedgerLoad] Accruals created:', result.created);

    const [perYear] = await pool.query(
      `SELECT LEFT(l.period,4) AS y, COUNT(*) AS c
         FROM employee_leave_ledger l
         JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
        WHERE ela.personnel_id = ?
        GROUP BY LEFT(l.period,4) ORDER BY y`,
      [pid]
    );
    console.log('[seedLeaveLedgerLoad] Records per year:', perYear);

    const [totals] = await pool.query(
      `SELECT COUNT(*) AS total FROM employee_leave_ledger l
         JOIN employee_leave_accounts ela ON ela.leave_account_id = l.leave_account_id
        WHERE ela.personnel_id = ?`,
      [pid]
    );
    console.log('[seedLeaveLedgerLoad] Total ledger rows:', totals[0].total);
    console.log('[seedLeaveLedgerLoad] View this employee in the UI to see the multi-year ledger.');
    console.log('[seedLeaveLedgerLoad] Cleanup with: node scripts/seedLeaveLedgerLoad.js --cleanup --yes');
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error('[seedLeaveLedgerLoad] Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

if (CLEANUP) {
  cleanup().catch((e) => { console.error(e); process.exit(1); });
} else {
  seed().catch((e) => { console.error(e); process.exit(1); });
}