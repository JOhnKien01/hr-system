const { pool } = require('../config/db');

// Migration: Security Passcode + application lock settings on users table.
//
//   security_passcode_hash        bcrypt digest of the application unlock
//                                 passcode. NULL means "not registered yet".
//   security_passcode_updated_at  when the passcode was last set/changed.
//   automatic_lock_enabled        inactivity auto-lock preference.
//   automatic_lock_minutes        inactivity timeout (1-120 minutes).
//
// The plaintext passcode never reaches the database. It is stored per user so
// it follows the account across browsers and survives a backend restart.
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
    console.log('Starting migration: security passcode...');

    await addColumn(conn, 'security_passcode_hash', 'VARCHAR(255) NULL DEFAULT NULL');
    await addColumn(conn, 'security_passcode_updated_at', 'TIMESTAMP NULL DEFAULT NULL');
    await addColumn(conn, 'automatic_lock_enabled', 'TINYINT(1) NOT NULL DEFAULT 1');
    await addColumn(conn, 'automatic_lock_minutes', 'INT NOT NULL DEFAULT 5');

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
