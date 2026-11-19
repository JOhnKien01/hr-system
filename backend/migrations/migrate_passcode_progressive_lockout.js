const { pool } = require('../config/db');

// Migration: progressive Security Passcode lockout state on users.
//
//   security_passcode_lock_level                 escalation level of the
//                                                current/last lockout (0 = none).
//                                                Survives lockout expiry, resets
//                                                only on successful verification.
//   security_passcode_last_lock_duration_seconds duration applied at that level,
//                                                persisted for audit/expiry logs.
//
// The existing failed-attempt counter and locked_until stay in place; this only
// adds the escalation history. Idempotent via information_schema.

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
    console.log('Starting migration: progressive passcode lockout...');

    await addColumn(conn, 'security_passcode_lock_level', 'TINYINT NOT NULL DEFAULT 0');
    await addColumn(
      conn,
      'security_passcode_last_lock_duration_seconds',
      'SMALLINT UNSIGNED NULL DEFAULT NULL'
    );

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
