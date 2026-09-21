/**
 * Strips stray double-quote characters (" / " / " ) from lookup name columns.
 *
 * These characters were introduced by the service-record bulk import (paste /
 * CSV) where ditto marks and CSV-style quoting leak into stored values such as
 * "Permanent", "LTO", "Regional Office", etc., and then show up inside the
 * dropdowns/filters that read these tables.
 *
 * The columns listed here are the exact ones the dropdown/filter endpoints
 * return (see employeeController.getDropdownOptions). Table/column names are
 * hardcoded below — no dynamic identifiers, so nothing user-supplied.
 *
 * Usage:
 *   node cleanupQuotes.js            # preview only — lists affected rows
 *   node cleanupQuotes.js --commit   # preview + apply the fixes
 *
 * Uses the same pool/default env as the app (backend/.env.local).
 */

const { pool } = require('./config/db');

// Table / column pairs whose displayed values may carry stray quotes.
const TARGETS = [
  ['employment_statuses', 'status_initial'],
  ['employment_statuses', 'status_name'],
  ['operating_unit', 'operating_unit_initial'],
  ['operating_unit', 'operating_unit_name'],
  ['place_assignment', 'place_name'],
  ['positions', 'position_code'],
  ['positions', 'position_title'],
  ['position_level', 'position_level_initial'],
  ['position_level', 'position_level_name'],
  ['area_type_code', 'area_initial'],
  ['area_type_code', 'area_type_name'],
  ['ppa_attribution', 'attribute_value'],
  ['plantilla_information', 'item_number'],
];

// MySQL can TRIM(BOTH '"') but not a character class; normalise curly quotes
// with REPLACE so "foo" and “foo” both become plain foo.
function cleanExpression(column) {
  return `TRIM(REPLACE(REPLACE(TRIM(BOTH '"' FROM \`${column}\`), '\u201C', ''), '\u201D', ''))`;
}

const dirtyLike = (column) =>
  `\`${column}\` LIKE '%"%' OR \`${column}\` LIKE '%\u201C%' OR \`${column}\` LIKE '%\u201D%'`;

async function main() {
  const apply = process.argv.includes('--commit');
  const connection = await pool.getConnection();
  let totalDirty = 0;

  try {
    await connection.beginTransaction();

    for (const [table, column] of TARGETS) {
      const dirtyWhere = dirtyLike(column);

      const [affected] = await connection.query(
        `SELECT COUNT(*) AS n FROM \`${table}\` WHERE ${dirtyWhere}`
      );
      const count = affected[0]?.n || 0;
      totalDirty += count;

      if (count > 0) {
        console.log(`[${table}.${column}] ${count} row(s) dirty`);

        if (!apply) {
          const [samples] = await connection.query(
            `SELECT \`${column}\` AS value FROM \`${table}\` WHERE ${dirtyWhere} LIMIT 5`
          );
          for (const row of samples) {
            console.log(`    -> "${row.value}"`);
          }
        } else {
          const [result] = await connection.query(
            `UPDATE \`${table}\` SET \`${column}\` = ${cleanExpression(column)} WHERE ${dirtyWhere}`
          );
          console.log(`    cleaned ${result.affectedRows} row(s)`);
        }
      }
    }

    if (!apply) {
      console.log(`\n${totalDirty} dirty value(s) found. Re-run with --commit to apply.`);
    } else {
      await connection.commit();
      console.log(`\nCleaned ${totalDirty} value(s) and committed.`);
    }
  } catch (err) {
    await connection.rollback();
    console.error('Failed:', err.message);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end();
  }
}

main();