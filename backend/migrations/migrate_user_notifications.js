// Migration: per-recipient notification state (Notification Center redesign).
//
// `notifications` is and stays a shared event store — a notification generated
// by a job is one row addressed to no one. reads/archives move into this new
// per-user table so each recipient owns their read/archive state independently.
//
// - Additive only: notifications rows/columns are never rewritten; the legacy
//   is_read/read_at columns are kept (unused by new code) and documented as
//   legacy. No destructive statements run anywhere in this script.
// - Idempotent: safe to run repeatedly (table/column/index checks + INSERT IGNORE).
// - `users` predates this repository, so the user_id column's exact type is
//   resolved from information_schema at runtime — the FK must match it exactly.
//
// Run: node migrate_user_notifications.js

const { pool } = require('../config/db');

async function tableExists(conn, table) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

async function indexExists(conn, table, index) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, index]
  );
  return rows[0].cnt > 0;
}

// Exact type of users.id, resolved at runtime (e.g. "int", "bigint unsigned").
async function getUserIdColumnType(conn) {
  const [rows] = await conn.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'id'`
  );
  if (rows.length === 0) {
    throw new Error("users.id column not found — cannot type user_notifications.user_id");
  }
  return rows[0].COLUMN_TYPE;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: user_notifications (per-recipient notification state)...');

    const userIdType = await getUserIdColumnType(conn);

    if (!(await tableExists(conn, 'user_notifications'))) {
      await conn.query(`
        CREATE TABLE user_notifications (
          user_notification_id INT AUTO_INCREMENT PRIMARY KEY,
          notification_id INT NOT NULL,
          user_id ${userIdType} NOT NULL,
          read_at TIMESTAMP NULL,
          archived_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_user_notifications (notification_id, user_id),
          INDEX idx_user_notifications_user (user_id, archived_at, read_at),
          INDEX idx_user_notifications_notification (notification_id),
          CONSTRAINT fk_user_notifications_notification
            FOREIGN KEY (notification_id) REFERENCES notifications(notification_id) ON DELETE CASCADE,
          CONSTRAINT fk_user_notifications_user
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      console.log('Created table: user_notifications');
    } else {
      // Repair path for partially created environments: add any missing column.
      for (const column of ['read_at', 'archived_at', 'created_at']) {
        if (!(await columnExists(conn, 'user_notifications', column))) {
          if (column === 'created_at') {
            await conn.query(`ALTER TABLE user_notifications ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`);
          } else {
            await conn.query(`ALTER TABLE user_notifications ADD COLUMN ${column} TIMESTAMP NULL`);
          }
          console.log(`Added missing column user_notifications.${column}`);
        }
      }
      console.log('Table user_notifications already exists');
    }

    for (const [index, definition] of [
      ['uq_user_notifications', 'UNIQUE KEY uq_user_notifications (notification_id, user_id)'],
      ['idx_user_notifications_user', 'INDEX idx_user_notifications_user (user_id, archived_at, read_at)'],
      ['idx_user_notifications_notification', 'INDEX idx_user_notifications_notification (notification_id)'],
    ]) {
      if (!(await indexExists(conn, 'user_notifications', index))) {
        await conn.query(`ALTER TABLE user_notifications ADD ${definition}`);
        console.log(`Added index ${index}`);
      }
    }

    // Backfill: every ACTIVE user gets one state row per existing notification
    // (account for inactivity between creation and now; pending_verification /
    // deactivated accounts are not recipients). INSERT IGNORE + the unique
    // (notification_id, user_id) pair make this idempotent.
    const [result] = await conn.query(
      `INSERT IGNORE INTO user_notifications (notification_id, user_id)
        SELECT n.notification_id, u.id
          FROM notifications n
          CROSS JOIN users u
         WHERE u.status = 'active'`
    );
    console.log(`Backfill complete: ${result.affectedRows ?? 0} recipient rows added (0 = already migrated).`);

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
