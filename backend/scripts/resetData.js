// backend/scripts/resetData.js
//
// Application-data reset tool.
//
// Clears every table that holds frontend-created / user-entered personnel
// data (employees, their dependent records, and the employee-scoped audit
// trail) in FK-safe child→parent order, inside ONE transaction — all or
// nothing.
//
// Reference / configuration data is PRESERVED: plantilla items, positions,
// operating units, places of assignment, area codes/types, position levels,
// ppa attribution, employment statuses, eligibilities, contract employment
// types, and the system-scoped trail (system_log). Nothing is hardcoded to
// specific rows (no names/IDs/plantilla numbers) — the whole reset set is
// cleared in full, so the tool stays correct however many employees exist.
//
// Usage:
//   node scripts/resetData.js                # interactive, full app-data reset
//   node scripts/resetData.js --yes          # skip the confirmation prompt
//   node scripts/resetData.js --dry-run      # counts only, nothing modified
//   node scripts/resetData.js --table service_record   # one table only
//
// `--all` is accepted for backwards compatibility with `npm run reset:all`;
// it selects the same application-data set (default). Reference/config
// tables are never cleared here — use `--table` for an explicit override.

const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local'), quiet: true });
const mysql = require('mysql2/promise');

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);

const DRY_RUN = hasFlag('--dry-run');
const YES = hasFlag('--yes');
const ALL_MODE = hasFlag('--all');

// Application data → reset. Ordered children→parents so plain DELETEs honor
// FK constraints (mirrors the per-employee purge order the backend uses).
const EMPLOYEE_TABLES = [
  'service_record',
  'official_employment',
  'contract_service_record',
  'contract_employment',
  'contract_information',
  'contact_information',
  'personnel_eligibility',
  'personnel_suspension',
  'employee_leave_accounts', // ledger rows cascade from the account
  'personnel',
  'audit_log',
];

// Reference/config data → preserved. Printed read-only so a reset can be
// verified afterwards against these same counts.
const REFERENCE_TABLES = [
  'plantilla_information',
  'positions',
  'operating_unit',
  'place_assignment',
  'area_code',
  'area_type_code',
  'position_level',
  'ppa_attribution',
  'employment_statuses',
  'eligibility',
  'contract_employment_types',
  'system_log',
];

const tableIdx = args.indexOf('--table');
const customTables = tableIdx !== -1
  ? args.slice(tableIdx + 1).filter((a) => !a.startsWith('--'))
  : [];

// `--all` maps to the same application-data reset as the default (it no
// longer clears reference data — that behaviour was removed on purpose).
const tables = customTables.length > 0 ? customTables : EMPLOYEE_TABLES;

// ── Helpers ─────────────────────────────────────────────────────────────────

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS n FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].n > 0;
}

async function countRows(conn, table) {
  const [[{ cnt }]] = await conn.query(`SELECT COUNT(*) AS cnt FROM \`${table}\``);
  return cnt;
}

async function printReferenceCounts(conn) {
  for (const table of REFERENCE_TABLES) {
    if (!(await tableExists(conn, table))) {
      console.log(`[resetData]   ${table.padEnd(30)} (table does not exist)`);
      continue;
    }
    console.log(`[resetData]   ${table.padEnd(30)} ${String(await countRows(conn, table)).padStart(7)} rows — preserved`);
  }
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('[resetData] Starting application data reset');

  const pool = mysql.createPool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME,
    // Same optional SSL handling as config/db.js (Aiven deployments).
    ...(process.env.DB_SSL_CA ? { ssl: { ca: fs.readFileSync(process.env.DB_SSL_CA) } } : {}),
  });

  const conn = await pool.getConnection();
  try {
    console.log(`[resetData] Connected to database ${process.env.DB_NAME}`);
    if (ALL_MODE) {
      console.log('[resetData] Note: --all selects the standard application-data reset; reference/config data is preserved.');
    }

    // Only tables that actually exist are touched (schema may differ per env).
    const existing = [];
    for (const table of tables) {
      if (await tableExists(conn, table)) {
        existing.push(table);
      } else {
        console.log(`[resetData] Skipping ${table} — table does not exist`);
      }
    }

    if (existing.length === 0) {
      console.log('[resetData] Nothing to reset. Aborted.');
      return;
    }

    console.log('[resetData] Application data to reset (child → parent order):');
    console.log(`[resetData]   ${existing.join(', ')}`);

    const before = {};
    console.log('[resetData] Row counts (before):');
    for (const table of existing) {
      before[table] = await countRows(conn, table);
      console.log(`[resetData]   ${table.padEnd(30)} ${String(before[table]).padStart(7)} rows`);
    }

    console.log('[resetData] Reference data (preserved, read-only):');
    await printReferenceCounts(conn);

    if (DRY_RUN) {
      console.log('[resetData] Dry run complete — no data was modified.');
      return;
    }

    if (!YES) {
      const readline = require('readline');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const answer = await new Promise((resolve) =>
        rl.question(
          `[resetData] This will DELETE all application data from ${existing.length} table(s). Reference/config data is preserved. Continue? (y/N) `,
          resolve
        )
      );
      rl.close();
      if (answer.trim().toLowerCase() !== 'y') {
        console.log('[resetData] Aborted — no data was modified.');
        return;
      }
    }

    let transactionStarted = false;
    let currentTable = null;
    try {
      await conn.beginTransaction();
      transactionStarted = true;
      console.log('[resetData] Clearing application data (single transaction)...');

      let removed = 0;
      for (const table of existing) {
        currentTable = table;
        const [result] = await conn.query(`DELETE FROM \`${table}\``);
        removed += result.affectedRows;
        const after = await countRows(conn, table);
        console.log(`[resetData]   ${table.padEnd(30)} ${String(before[table]).padStart(7)} → ${String(after).padStart(7)}`);
      }

      await conn.commit();
      console.log(`[resetData] Removed ${removed} row(s) across ${existing.length} table(s)`);

      console.log('[resetData] Reference data after reset (must match before):');
      await printReferenceCounts(conn);

      console.log('[resetData] Application data reset complete.');
    } catch (err) {
      if (transactionStarted) await conn.rollback().catch(() => {});
      console.error(
        `[resetData] FAILED at ${currentTable}: ${err.message}` +
        ' — transaction rolled back, no data was modified.'
      );
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(`[resetData] Fatal: ${err.message}`);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[resetData] Fatal error:', err.message);
  process.exit(1);
});