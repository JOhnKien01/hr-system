const { pool } = require('./config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Cleanup: remove leftover place_assignment rows (ids 20–38)
//
// Background: the service-record form used to auto-create rows in
// place_assignment when the typed station didn't exist. That feature was
// removed, but the rows it created are still in the table. This script
// deletes place_assignment_id 20..38.
//
// Safety:
//   1. Prints the rows it is about to delete (preview).
//   2. Scans information_schema for ANY table with a foreign key pointing at
//      place_assignment and reports rows that still reference ids 20–38.
//   3. Aborts WITHOUT deleting if references exist — delete those references
//      first (or re-run with --force, which nulls out nullable FK columns
//      before deleting).
//
// Usage:
//   node cleanup_place_assignment.js            # preview + guarded delete
//   node cleanup_place_assignment.js --force    # null-out nullable refs, then delete
// ─────────────────────────────────────────────────────────────────────────────

const RANGE_START = 20;
const RANGE_END = 38;
const FORCE = process.argv.includes('--force');

async function cleanup() {
  const conn = await pool.getConnection();
  try {
    console.log(`Cleanup: deleting place_assignment ids ${RANGE_START}-${RANGE_END}${FORCE ? ' (FORCE)' : ''}...`);

    // 1) Preview the rows we're about to remove.
    const [rows] = await conn.query(
      `SELECT place_assignment_id, place_name
       FROM place_assignment
       WHERE place_assignment_id BETWEEN ? AND ?
       ORDER BY place_assignment_id`,
      [RANGE_START, RANGE_END]
    );

    if (rows.length === 0) {
      console.log('No rows found in the 20-38 range. Nothing to do.');
      return;
    }

    console.log(`Found ${rows.length} row(s) to delete:`);
    for (const row of rows) {
      console.log(`  ${row.place_assignment_id}\t${row.place_name}`);
    }

    // 2) Find every table that references place_assignment via a foreign key.
    //    (KEY_COLUMN_USAGE has no nullability info, so join with COLUMNS.)
    const [refs] = await conn.query(
      `SELECT kcu.TABLE_NAME, kcu.COLUMN_NAME, c.IS_NULLABLE
       FROM information_schema.KEY_COLUMN_USAGE kcu
       JOIN information_schema.COLUMNS c
         ON c.TABLE_SCHEMA = kcu.TABLE_SCHEMA
        AND c.TABLE_NAME = kcu.TABLE_NAME
        AND c.COLUMN_NAME = kcu.COLUMN_NAME
       WHERE kcu.REFERENCED_TABLE_NAME = 'place_assignment'
         AND kcu.REFERENCED_TABLE_SCHEMA = DATABASE()`
    );

    // 3) Count live references to the doomed ids, table by table.
    const blockers = [];
    for (const ref of refs) {
      const [[{ count }]] = await conn.query(
        `SELECT COUNT(*) AS count FROM \`${ref.TABLE_NAME}\` WHERE \`${ref.COLUMN_NAME}\` BETWEEN ? AND ?`,
        [RANGE_START, RANGE_END]
      );
      if (count > 0) {
        blockers.push({ table: ref.TABLE_NAME, column: ref.COLUMN_NAME, nullable: ref.IS_NULLABLE === 'YES', count });
      }
    }

    if (blockers.length > 0) {
      console.log('\nForeign-key references found pointing at ids 20-38:');
      for (const b of blockers) {
        console.log(`  ${b.table}.${b.column}: ${b.count} row(s)${b.nullable ? ' (nullable)' : ' (NOT NULL)'}`);
      }

      if (!FORCE) {
        console.log('\nAborting — nothing was deleted.');
        console.log('Re-point or delete those referencing rows first, then re-run.');
        console.log('Or re-run with --force to NULL out nullable references before deleting.');
        return;
      }

      // Force mode: detach nullable references so the delete can proceed.
      console.log('\n--force: nulling out nullable references...');
      for (const b of blockers) {
        if (!b.nullable) {
          console.log(`  SKIPPED ${b.table}.${b.column} (NOT NULL — handle manually, ${b.count} row(s))`);
          continue;
        }
        const [result] = await conn.query(
          `UPDATE \`${b.table}\` SET \`${b.column}\` = NULL WHERE \`${b.column}\` BETWEEN ? AND ?`,
          [RANGE_START, RANGE_END]
        );
        console.log(`  ${b.table}.${b.column}: detached ${result.affectedRows} row(s)`);
      }
    }

    // 4) Delete the leftover rows.
    const [result] = await conn.query(
      `DELETE FROM place_assignment WHERE place_assignment_id BETWEEN ? AND ?`,
      [RANGE_START, RANGE_END]
    );
    console.log(`\nDeleted ${result.affectedRows} row(s) from place_assignment.`);
    console.log('Cleanup successful.');
  } catch (err) {
    console.error('Cleanup failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    process.exit();
  }
}

cleanup();
