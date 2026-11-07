const { pool } = require('../config/db');

// Migration: user preferences column on users table.
//
// Stores per-user UI preferences (theme, theme memory, etc.) as JSON so
// they persist across devices/browsers instead of living only in localStorage.
//
// Idempotent: checks information_schema before adding the column.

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
    console.log('Starting migration: user preferences column...');

    if (!(await columnExists(conn, 'users', 'preferences'))) {
      await conn.query(
        `ALTER TABLE users ADD COLUMN preferences JSON NULL DEFAULT NULL AFTER office`
      );
      console.log('Column users.preferences added.');
    } else {
      console.log('Column users.preferences already exists — skipped.');
    }

    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    process.exit();
  }
}

migrate();
