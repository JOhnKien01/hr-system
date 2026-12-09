const { pool } = require('../config/db');

// Migration: drop the lookup_audit table.
//
// The lookup write API was removed on 2026-11-10, so this table has no writer.
// It only ever existed from a discarded draft of that fix and is expected to be
// empty. To avoid silently destroying audit history, the script refuses to drop
// the table when it still contains rows.
//
// Idempotent: a missing table is a no-op.

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function rowCount(conn, table) {
  const [rows] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${table}`);
  return rows[0].cnt;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Dropping lookup_audit (lookup write API removed)...');

    if (!(await tableExists(conn, 'lookup_audit'))) {
      console.log('Table lookup_audit already absent - skipped.');
    } else {
      const rows = await rowCount(conn, 'lookup_audit');
      if (rows > 0) {
        console.error(
          `Table lookup_audit has ${rows} row(s); refusing to drop audit data. `
          + 'Export or review the rows first, then re-run.'
        );
        process.exitCode = 1;
      } else {
        await conn.query('DROP TABLE lookup_audit');
        console.log('Table lookup_audit dropped.');
      }
    }

    if (process.exitCode !== 1) console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    process.exit();
  }
}

migrate();
