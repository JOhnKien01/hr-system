const { pool } = require('../config/db');

// Migration: harden the account password-change OTP challenge.
//
//   password_change_auth_hash              HMAC of the single-use token issued after verify
//   password_change_auth_expires_at        short-lived authorization window
//   password_change_otp_locked_until       temporary verification block after 5 wrong codes
//   password_change_otp_request_count      DB-backed OTP generation budget (5 / hour)
//   password_change_otp_request_window_start start of that budget window
//
// All state stays on the single users row: no second challenge table, and no
// registration verification state is touched. Idempotent via information_schema.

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
    console.log('Starting migration: password change OTP authorization...');

    await addColumn(conn, 'password_change_auth_hash', 'CHAR(64) NULL DEFAULT NULL');
    await addColumn(conn, 'password_change_auth_expires_at', 'DATETIME NULL DEFAULT NULL');
    await addColumn(conn, 'password_change_otp_locked_until', 'DATETIME NULL DEFAULT NULL');
    await addColumn(conn, 'password_change_otp_request_count', 'INT NOT NULL DEFAULT 0');
    await addColumn(conn, 'password_change_otp_request_window_start', 'DATETIME NULL DEFAULT NULL');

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
