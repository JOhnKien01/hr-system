// Migration: drop personnel.maiden_name — the free-text duplicate of the
// structured maiden_first_name / maiden_middle_name / maiden_last_name columns.
//
// Why: every writer already derived the single field as
// CONCAT_WS(first, middle, last), so the column was a second source of truth
// that could drift. The API now returns that same expression AS maiden_name, so
// the profile view and the PDF/XLSX exports keep their `maiden_name` key.
//
// Guarded: aborts (and lists the ids) if any row has a maiden_name the three
// parts cannot reproduce, so no data can be lost silently. Idempotent: safe to
// re-run.
//
// Run: node migrate_personnel_drop_maiden_name.js

const { pool } = require('../config/db');

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

const MAIDEN_PARTS_SQL = `CONCAT_WS(' ', NULLIF(maiden_first_name, ''),
  NULLIF(maiden_middle_name, ''), NULLIF(maiden_last_name, ''))`;

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: drop personnel.maiden_name...');

    if (!(await columnExists(conn, 'personnel', 'maiden_name'))) {
      console.log('Column personnel.maiden_name already dropped');
    } else {
      const [orphans] = await conn.query(
        `SELECT personnel_id FROM personnel
          WHERE maiden_name IS NOT NULL AND maiden_name <> ''
            AND TRIM(${MAIDEN_PARTS_SQL}) = ''`
      );
      if (orphans.length) {
        throw new Error(
          `Aborting: ${orphans.length} personnel row(s) hold a maiden_name that the split columns cannot reproduce ` +
            `(ids: ${orphans.map((row) => row.personnel_id).join(', ')}). ` +
            'Copy them into maiden_first_name / maiden_middle_name / maiden_last_name, then re-run.'
        );
      }

      await conn.query('ALTER TABLE personnel DROP COLUMN maiden_name');
      console.log('Dropped column personnel.maiden_name');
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
