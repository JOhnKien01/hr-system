const { pool } = require('./config/db');

// ─────────────────────────────────────────────────────────────────────────────
// Migration: three-state record model for employees
//
//   Active    — deleted_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL
//   Archived  — archived_at set (historical/reference data, restorable)
//   Trash     — trashed_at set (marked for deletion, restorable or purgeable)
//               (trashed_at aliases the legacy deleted_at column)
//
// Employment status (Permanent, Temporary, ...) is untouched — it stays a
// separate concept from the record's active/archived/trashed state.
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
    console.log('Starting migration: employee record states (archive / trash)...');

    if (!(await columnExists(conn, 'personnel', 'archived_at'))) {
      await conn.query(
        'ALTER TABLE personnel ADD COLUMN archived_at TIMESTAMP NULL DEFAULT NULL AFTER deleted_at'
      );
      console.log('Column personnel.archived_at added.');
    } else {
      console.log('Column personnel.archived_at already exists — skipped.');
    }

    if (!(await columnExists(conn, 'personnel', 'trashed_at'))) {
      await conn.query(
        'ALTER TABLE personnel ADD COLUMN trashed_at TIMESTAMP NULL DEFAULT NULL AFTER archived_at'
      );
      console.log('Column personnel.trashed_at added.');
    } else {
      console.log('Column personnel.trashed_at already exists — skipped.');
    }

    // Indexes to keep the filtered lists fast.
    const [indexes] = await conn.query(`SHOW INDEX FROM personnel WHERE Key_name = 'idx_personnel_archived_at'`);
    if (indexes.length === 0) {
      await conn.query('ALTER TABLE personnel ADD INDEX idx_personnel_archived_at (archived_at)');
      console.log('Index idx_personnel_archived_at added.');
    }
    const [indexes2] = await conn.query(`SHOW INDEX FROM personnel WHERE Key_name = 'idx_personnel_trashed_at'`);
    if (indexes2.length === 0) {
      await conn.query('ALTER TABLE personnel ADD INDEX idx_personnel_trashed_at (trashed_at)');
      console.log('Index idx_personnel_trashed_at added.');
    }

    // Sanity report: current distribution across the three states.
    const [[stats]] = await conn.query(
      `SELECT
         SUM(CASE WHEN deleted_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL THEN 1 ELSE 0 END) AS active,
         SUM(CASE WHEN archived_at IS NOT NULL THEN 1 ELSE 0 END) AS archived,
         SUM(CASE WHEN trashed_at IS NOT NULL OR deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trashed
       FROM personnel`
    );
    console.log(`\nRecord states — active: ${stats.active}, archived: ${stats.archived}, trashed: ${stats.trashed}`);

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
