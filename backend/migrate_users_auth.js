const { pool } = require('./config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Migration: real authentication for the users table
//
//   password_hash    VARCHAR(255) NULL — bcrypt hash; NULL until the account sets a password
//   role             ENUM('user','admin') DEFAULT 'user' — public sign-up can never set it
//   email_verified   TINYINT(1) DEFAULT 0 — password logins & app access gated on this
//
//   verification_token_hash CHAR(64) NULL — sha256 of the single-use verification token
//   verification_expires_at DATETIME NULL
//   reset_token_hash        CHAR(64) NULL — sha256 of the single-use reset token
//   reset_expires_at        DATETIME NULL
//
// Plaintext tokens are never stored — only their sha256 digest. The raw token
// lives only in the email link (and the caller's session, never in the DB).
//
// Idempotent: checks information_schema before altering.
// ─────────────────────────────────────────────────────────────────────────────

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: users authentication columns...');

    const columns = [
      ['password_hash', 'VARCHAR(255) NULL DEFAULT NULL AFTER picture'],
      ['role', "ENUM('user','admin') NOT NULL DEFAULT 'user' AFTER password_hash"],
      ['email_verified', "TINYINT(1) NOT NULL DEFAULT 0 AFTER role"],
      ['verification_token_hash', 'CHAR(64) NULL DEFAULT NULL AFTER email_verified'],
      ['verification_expires_at', 'DATETIME NULL DEFAULT NULL AFTER verification_token_hash'],
      ['reset_token_hash', 'CHAR(64) NULL DEFAULT NULL AFTER verification_expires_at'],
      ['reset_expires_at', 'DATETIME NULL DEFAULT NULL AFTER reset_token_hash'],
    ];

    for (const [name, definition] of columns) {
      if (!(await columnExists(conn, 'users', name))) {
        await conn.query(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
        console.log(`Column users.${name} added.`);
      } else {
        console.log(`Column users.${name} already exists — skipped.`);
      }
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
