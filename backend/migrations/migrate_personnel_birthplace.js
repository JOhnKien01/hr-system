// Migration: personnel.birthplace — place of birth for the Personal Information
// card on the Employee profile and Add Employee form.
//
// Additive only: one nullable VARCHAR(255) column next to date_of_birth.
// Nullable so every existing personnel row stays valid untouched. Idempotent.
//
// Run: node migrate_personnel_birthplace.js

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
    console.log('Starting migration: personnel.birthplace...');

    if (!(await columnExists(conn, 'personnel', 'birthplace'))) {
      await conn.query(
        `ALTER TABLE personnel ADD COLUMN birthplace VARCHAR(255) NULL AFTER date_of_birth`
      );
      console.log('Added column personnel.birthplace');
    } else {
      console.log('Column personnel.birthplace already exists');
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
