#!/usr/bin/env node
// scripts/resetData.js
//
// Clears sample/test data from the HRIS database.
//
// Usage:
//   node scripts/resetData.js                # interactive, employees only
//   node scripts/resetData.js --all          # interactive, everything
//   node scripts/resetData.js --dry-run      # preview only, no changes
//   node scripts/resetData.js --yes          # skip confirmation prompt
//   node scripts/resetData.js --table personnel --table service_record
//                                              # specific tables only
//
// Modes:
//   (default)  employees   — clears employee records, service records, contacts,
//                            employment links. Reference tables (positions,
//                            statuses, etc.) are preserved.
//   --all      all         — clears EVERYTHING including reference/lookup tables.
//                            Tables will be empty after this.

require('dotenv').config({ path: process.env.ENV_FILE || require('path').join(__dirname, '..', '.env.local') });
const mysql = require('mysql2/promise');

// ── Table groups ───────────────────────────────────────────────────────────────

const EMPLOYEE_TABLES = [
  'service_record',
  'personnel_eligibility',
  'contact_information',
  'official_employment',
  'contract_employment',
  'contract_information',
  'personnel',
];

const REFERENCE_TABLES = [
  'plantilla_information',
  'eligibility',
  'employment_statuses',
  'positions',
  'operating_unit',
  'place_assignment',
  'area_code',
  'area_type_code',
  'position_level',
  'ppa_attribution',
];

// ── Arg parsing ────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);

const DRY_RUN   = hasFlag('--dry-run');
const YES       = hasFlag('--yes');
const ALL_MODE  = hasFlag('--all');

const tableIdx = args.indexOf('--table');
const customTables = tableIdx !== -1
  ? args.slice(tableIdx + 1).filter((a) => !a.startsWith('--'))
  : [];

let tables;
if (customTables.length > 0) {
  tables = customTables;
} else if (ALL_MODE) {
  tables = [...EMPLOYEE_TABLES, ...REFERENCE_TABLES];
} else {
  tables = EMPLOYEE_TABLES;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function tableLabel(name) {
  const isEmployee = EMPLOYEE_TABLES.includes(name);
  return `${name} ${isEmployee ? '(data)' : '(reference)'}`;
}

async function countRows(pool, table) {
  const [[{ cnt }]] = await pool.query(`SELECT COUNT(*) AS cnt FROM \`${table}\``);
  return cnt;
}

// ── Main ───────────────────────────────────────────────────────────────────────

async function main() {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║            HRIS — Sample Data Reset Tool                ║');
  console.log('╠══════════════════════════════════════════════════════════╣');
  console.log(`║  Mode: ${ALL_MODE ? 'FULL RESET (all tables)'.padEnd(48) : 'EMPLOYEES ONLY'.padEnd(48)}║`);
  if (DRY_RUN) {
    console.log('║  *** DRY RUN — no data will be modified ***            ║');
  }
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');

  // Connect
  const pool = mysql.createPool({
    user:     process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host:     process.env.DB_HOST,
    port:     process.env.DB_PORT,
    database: process.env.DB_NAME,
  });

  try {
    // ── Show current row counts ──────────────────────────────────────────────
    console.log('Current row counts:');
    console.log('─'.repeat(50));
    const beforeCounts = {};
    for (const table of tables) {
      try {
        beforeCounts[table] = await countRows(pool, table);
        console.log(`  ${tableLabel(table).padEnd(38)} ${String(beforeCounts[table]).padStart(6)} rows`);
      } catch (err) {
        if (err.code === 'ER_NO_SUCH_TABLE') {
          console.log(`  ${tableLabel(table).padEnd(38)}   (table does not exist)`);
          beforeCounts[table] = null;
        } else {
          throw err;
        }
      }
    }
    console.log('');

    if (DRY_RUN) {
      console.log('Dry run complete — no data was modified.');
      return;
    }

    // ── Confirm ──────────────────────────────────────────────────────────────
    if (!YES) {
      const readline = require('readline');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const answer = await new Promise((resolve) =>
        rl.question(`⚠  This will DELETE all data from ${tables.length} table(s). Continue? (y/N) `, resolve)
      );
      rl.close();
      if (answer.toLowerCase() !== 'y') {
        console.log('Aborted.');
        return;
      }
    }

    // ── Execute ──────────────────────────────────────────────────────────────
    console.log('');
    console.log('Clearing tables...');
    console.log('');

    // Disable FK checks so we can truncate in any order.
    await pool.query('SET FOREIGN_KEY_CHECKS = 0');

    for (const table of tables) {
      try {
        await pool.query(`DELETE FROM \`${table}\``);
        // Reset AUTO_INCREMENT back to 1 so IDs start fresh.
        await pool.query(`ALTER TABLE \`${table}\` AUTO_INCREMENT = 1`);
        const afterCount = await countRows(pool, table);
        console.log(`  ✓ ${table.padEnd(35)} cleared (${beforeCounts[table]} → ${afterCount})`);
      } catch (err) {
        if (err.code === 'ER_NO_SUCH_TABLE') {
          console.log(`  ⊘ ${table.padEnd(35)} skipped (table does not exist)`);
        } else {
          console.error(`  ✗ ${table.padEnd(35)} FAILED: ${err.message}`);
        }
      }
    }

    await pool.query('SET FOREIGN_KEY_CHECKS = 1');

    console.log('');
    console.log('Done. All selected tables have been cleared.');
    console.log('');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});
