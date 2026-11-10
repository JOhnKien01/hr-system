const { pool } = require('../config/db');

// Migration: passcode lockout state on users table.
//
//   security_passcode_failed_attempts  consecutive failed verify attempts
//                                      since the last success or lockout.
//   security_passcode_locked_until     server-side lockout expiration
//                                      (NULL = not locked). While the lockout
//                                      is active, verify requests are rejected
//                                      WITHOUT counting as new attempts and
//                                      WITHOUT extending the lockout.
//
// Idempotent: checks information_schema before adding each column.

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function addColumn(conn, column, definition) {
  if (await columnExists(conn, 'users', column)) {
    console.log(`Column users.${column} already exists — skipped.`);
    return;
  }
  await conn.query(`ALTER TABLE users ADD COLUMN ${column} ${definition}`);
  console.log(`Column users.${column} added.`);
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: passcode lockout...');

    await addColumn(conn, 'security_passcode_failed_attempts', 'INT NOT NULL DEFAULT 0');
    await addColumn(conn, 'security_passcode_locked_until', 'DATETIME NULL DEFAULT NULL');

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
