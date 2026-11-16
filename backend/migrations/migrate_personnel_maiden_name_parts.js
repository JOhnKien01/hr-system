// Migration: personnel.maiden_last_name / maiden_first_name /
// maiden_middle_name — the structured maiden (birth) name captured by the
// Plantilla Add Employee form's Current Name / Maiden Name switch.
//
// Additive only: three nullable columns next to the existing name columns
// (VARCHAR(255), matching first/middle/last). Nullable so every existing
// personnel row stays valid untouched. Idempotent: safe to run repeatedly.
//
// The pre-existing single `maiden_name` column (migrate_personnel_maiden_name.js)
// is kept for the profile pages' free-text maiden name; these three columns hold
// the structured split captured by the Add form. No destructive statements.
//
// Run: node migrate_personnel_maiden_name_parts.js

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
    console.log('Starting migration: personnel maiden name parts...');

    const columns = [
      { name: 'maiden_last_name', after: 'last_name' },
      { name: 'maiden_first_name', after: 'maiden_last_name' },
      { name: 'maiden_middle_name', after: 'maiden_first_name' },
    ];

    for (const col of columns) {
      if (!(await columnExists(conn, 'personnel', col.name))) {
        await conn.query(
          `ALTER TABLE personnel ADD COLUMN ${col.name} VARCHAR(255) NULL AFTER ${col.after}`
        );
        console.log(`Added column personnel.${col.name}`);
      } else {
        console.log(`Column personnel.${col.name} already exists`);
      }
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
