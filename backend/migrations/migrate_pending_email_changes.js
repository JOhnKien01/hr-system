const { pool } = require('../config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Migration: pending_email_changes
//
//   pending_email_changes — one row per in-flight login-email change request.
//   Created by POST /api/account/request-email-change, consumed by
//   GET /api/account/confirm-email-change, deleted on success.
//
//   user_id is UNIQUE (one pending request per account at a time) and the
//   confirmation token is stored as a SHA-256 hash (UNIQUE) so the raw token
//   is never persisted. Rows expire via expires_at and are removed on confirm.
//
// Idempotent: checks information_schema before creating the table.
// ─────────────────────────────────────────────────────────────────────────────

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: pending_email_changes table...');

    if (!(await tableExists(conn, 'pending_email_changes'))) {
      await conn.query(`
        CREATE TABLE pending_email_changes (
          id int NOT NULL AUTO_INCREMENT,
          user_id int NOT NULL,
          new_email varchar(255) NOT NULL,
          token_hash char(64) NOT NULL,
          expires_at datetime NOT NULL,
          created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uniq_pending_user (user_id),
          UNIQUE KEY uniq_pending_token (token_hash),
          CONSTRAINT fk_pending_email_user
            FOREIGN KEY (user_id) REFERENCES users (id)
            ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
      `);
      console.log('Table pending_email_changes created.');
    } else {
      console.log('Table pending_email_changes already exists — skipped.');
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
