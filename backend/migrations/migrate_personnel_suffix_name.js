// Migration: personnel.suffix_name — optional name suffix (Jr., Sr., II, III, IV)
// captured by every personnel creation/edit form.
//
// Additive only: one nullable VARCHAR(50) column next to last_name. Nullable so
// every existing personnel row stays valid untouched, and legacy records that
// stored a suffix inside last_name keep working. Idempotent: safe to re-run.
//
// Run: node migrate_personnel_suffix_name.js

const { pool } = require('../config/db');

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: personnel.suffix_name...');

    if (!(await columnExists(conn, 'personnel', 'suffix_name'))) {
      await conn.query(
        `ALTER TABLE personnel ADD COLUMN suffix_name VARCHAR(50) NULL AFTER last_name`
      );
      console.log('Added column personnel.suffix_name');
    } else {
      console.log('Column personnel.suffix_name already exists');
    }

    console.log('Migration completed successfully.');
  } catch (err) {
    console.error('Migration failed:', err);
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
}

migrate();
