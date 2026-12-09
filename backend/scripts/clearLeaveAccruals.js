// backend/scripts/clearLeaveAccruals.js
//
// Removes the MONTHLY ACCRUAL rows the leave ledger generated for itself.
//
// The ledger is a manual system: the office records the credits and absences
// that actually happened. The automatic sweep had filled every eligible
// employee's account with a 1.250 credit for every month since their date
// hired, which produced rows nobody entered. This script deletes exactly
// those generated rows.
//
// It NEVER touches:
//   * manually entered rows (LEAVE_DEDUCTION / ADJUSTMENT)
//   * the VL/SL accounts themselves
//   * any other table
//
// Usage:
//   node scripts/clearLeaveAccruals.js              # dry run: counts only
//   node scripts/clearLeaveAccruals.js --yes        # actually delete
//   node scripts/clearLeaveAccruals.js --yes --period 2026-01
//
// Run with --yes to delete. Without it nothing is modified.

const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local'), quiet: true });
const mysql = require('mysql2/promise');

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
const DRY_RUN = !hasFlag('--yes');
const periodIdx = args.indexOf('--period');
const PERIOD = periodIdx !== -1 ? args[periodIdx + 1] : null;

async function main() {
  console.log('[clearLeaveAccruals] Application-data cleanup of generated leave accruals');

  const pool = mysql.createPool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME,
    ...(process.env.DB_SSL_CA ? { ssl: { ca: require('fs').readFileSync(process.env.DB_SSL_CA) } } : {}),
  });

  const conn = await pool.getConnection();
  try {
    const where = ["l.transaction_type = 'ACCRUAL'"];
    const params = [];
    if (PERIOD) {
      where.push('l.period = ?');
      params.push(PERIOD);
    }

    const [before] = await conn.query(
      `SELECT COUNT(*) AS cnt FROM employee_leave_ledger l WHERE ${where.join(' AND ')}`,
      params
    );
    const [manual] = await conn.query(
      "SELECT COUNT(*) AS cnt FROM employee_leave_ledger WHERE transaction_type <> 'ACCRUAL'"
    );
    const [accounts] = await conn.query('SELECT COUNT(*) AS cnt FROM employee_leave_accounts');

    console.log(`[clearLeaveAccruals] Generated accrual rows : ${before[0].cnt}`);
    console.log(`[clearLeaveAccruals] Manually entered rows   : ${manual[0].cnt} (kept)`);
    console.log(`[clearLeaveAccruals] Leave accounts           : ${accounts[0].cnt} (kept)`);

    if (DRY_RUN) {
      console.log('[clearLeaveAccruals] Dry run - nothing was modified. Re-run with --yes to delete.');
      return;
    }

    await conn.beginTransaction();
    const [result] = await conn.query(
      `DELETE l FROM employee_leave_ledger l WHERE ${where.join(' AND ')}`,
      params
    );
    await conn.commit();
    console.log(`[clearLeaveAccruals] Removed ${result.affectedRows} generated accrual row(s).`);
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(`[clearLeaveAccruals] FAILED: ${err.message}`);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[clearLeaveAccruals] Fatal:', err.message);
  process.exit(1);
});
