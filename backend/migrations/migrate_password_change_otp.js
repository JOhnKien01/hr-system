const { pool } = require('../config/db');

// Migration: dedicated email-OTP state for the account Change Password flow.
//
//   password_change_otp_hash        sha256 digest of the 6-digit code
//   password_change_otp_expires_at  server-side expiry (5 minutes)
//   password_change_otp_attempts    consecutive wrong codes, capped at 5
//   password_change_otp_last_sent_at resend cooldown marker (60 seconds)
//
// These are deliberately separate from the registration verification columns:
// a change-password code must never clear or overwrite a pending registration.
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
    console.log('Starting migration: password change OTP...');

    await addColumn(conn, 'password_change_otp_hash', 'CHAR(64) NULL DEFAULT NULL');
    await addColumn(conn, 'password_change_otp_expires_at', 'DATETIME NULL DEFAULT NULL');
    await addColumn(conn, 'password_change_otp_attempts', 'INT NOT NULL DEFAULT 0');
    await addColumn(conn, 'password_change_otp_last_sent_at', 'DATETIME NULL DEFAULT NULL');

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
