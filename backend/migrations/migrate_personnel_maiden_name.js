// Migration: personnel.maiden_name — maiden name for the Personal Information
// card on the Employee / Contract of Service profile pages.
//
// Additive only: one nullable column next to the other name columns
// (first/middle/last are VARCHAR(255)). Nullable so every existing personnel
// row stays valid untouched. Idempotent: safe to run repeatedly.
//
// Run: node migrate_personnel_maiden_name.js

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
    console.log('Starting migration: personnel.maiden_name...');

    if (!(await columnExists(conn, 'personnel', 'maiden_name'))) {
      await conn.query(
        `ALTER TABLE personnel ADD COLUMN maiden_name VARCHAR(255) NULL
         AFTER middle_name`
      );
      console.log('Added column personnel.maiden_name');
    } else {
      console.log('Column personnel.maiden_name already exists');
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
