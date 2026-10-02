const { pool } = require('./config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Migration: DB-backed suspension records for employees
//
//   personnel_suspension — one row per suspension event. An employee may have
//   many (the Suspension History table on the profile), the most recent one
//   (by suspension_start, then suspension_id) is treated as "the" suspension.
//
//   suspension_start DATE NOT NULL  — first day of the suspension
//   suspension_end   DATE NULL      — NULL means the suspension is ongoing
//   remarks          VARCHAR(255)   — free-text context for the action
//   removed_at       TIMESTAMP NULL — set when the suspension is "removed"
//                                   from the profile; the row stays as history
//
//   FK → personnel(personnel_id) ON DELETE CASCADE so purging an employee
//   removes their suspension history with them.
//
// Idempotent: checks information_schema before creating.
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
    console.log('Starting migration: personnel_suspension table...');

    if (!(await tableExists(conn, 'personnel_suspension'))) {
      await conn.query(`
        CREATE TABLE personnel_suspension (
          suspension_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          personnel_id INT NOT NULL,
          suspension_start DATE NOT NULL,
          suspension_end DATE NULL DEFAULT NULL,
          remarks VARCHAR(255) NULL DEFAULT NULL,
          removed_at TIMESTAMP NULL DEFAULT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (suspension_id),
          CONSTRAINT fk_suspension_personnel
            FOREIGN KEY (personnel_id) REFERENCES personnel (personnel_id)
            ON DELETE CASCADE,
          INDEX idx_suspension_personnel (personnel_id, suspension_start)
        ) ENGINE=InnoDB
      `);
      console.log('Table personnel_suspension created.');
    } else {
      console.log('Table personnel_suspension already exists — skipped.');
    }

    // Tables created before the soft-remove feature lack the column.
    if (!(await columnExists(conn, 'personnel_suspension', 'removed_at'))) {
      await conn.query(
        'ALTER TABLE personnel_suspension ADD COLUMN removed_at TIMESTAMP NULL DEFAULT NULL AFTER remarks'
      );
      console.log('Column personnel_suspension.removed_at added.');
    } else {
      console.log('Column personnel_suspension.removed_at already exists — skipped.');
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
