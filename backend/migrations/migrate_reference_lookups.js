// Migration: deliver the reference lookups to every install.
//
// seed.sql is imported only into a brand new database, so a lookup row added in
// a release never reached an upgraded machine (TODO.md item 8). This migration
// applies backend/migrations/data/referenceLookups.js to the existing schema.
//
// It only inserts and updates rows whose primary key is listed in that file; it
// never deletes, never touches office-owned tables (offices, positions,
// plantilla items, places of assignment, area codes, PPAs, eligibilities) and
// leaves every server-managed column (timestamps, audit fields) alone.
//
// Idempotent: a second run reports "unchanged" for every row.
//
// Run from backend/:  node migrations/migrate_reference_lookups.js

const { pool } = require('../config/db');
const { lookups } = require('./data/referenceLookups');

async function tableHasColumn(connection, table, column) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS found FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].found > 0;
}

async function migrate() {
  const connection = await pool.getConnection();
  try {
    let inserted = 0;
    let updated = 0;
    let unchanged = 0;

    for (const lookup of lookups) {
      const { table, columns, rows } = lookup;
      const key = columns[0];
      const updateColumns = columns.slice(1);

      if (!(await tableHasColumn(connection, table, key))) {
        // A very old install may not have the table yet; its own migration will
        // create it, and this one runs again after that release.
        console.log(`[reference-lookups] ${table}: table or key column missing - skipped.`);
        continue;
      }

      const insertSql =
        `INSERT INTO \`${table}\` (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
      // The key column is matched, never rewritten.
      const updateSql =
        `UPDATE \`${table}\` SET ${updateColumns.map((c) => `\`${c}\` = ?`).join(', ')} ` +
        `WHERE \`${key}\` = ?`;

      // Existence is checked per row instead of reading affected rows from an
      // upsert: on this server an unchanged ON DUPLICATE KEY UPDATE row reports
      // affectedRows = 1, the same as an insert.
      let tableInserted = 0;
      let tableUpdated = 0;
      let tableUnchanged = 0;
      for (const row of rows) {
        const [existing] = await connection.query(
          `SELECT 1 FROM \`${table}\` WHERE \`${key}\` = ? LIMIT 1`,
          [row[0]]
        );
        if (existing.length === 0) {
          await connection.query(insertSql, row);
          tableInserted += 1;
          continue;
        }
        const [result] = await connection.query(updateSql, [...row.slice(1), row[0]]);
        if (result.changedRows > 0) tableUpdated += 1;
        else tableUnchanged += 1;
      }
      inserted += tableInserted;
      updated += tableUpdated;
      unchanged += tableUnchanged;
      console.log(
        `[reference-lookups] ${table}: ${tableInserted} added, ${tableUpdated} updated, ${tableUnchanged} unchanged.`
      );
    }

    console.log(
      `[reference-lookups] done: ${inserted} added, ${updated} updated, ${unchanged} unchanged.`
    );
    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    connection.release();
    await pool.end();
  }
}

migrate();
