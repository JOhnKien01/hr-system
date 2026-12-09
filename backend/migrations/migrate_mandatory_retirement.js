const { pool } = require('../config/db');

// Migration: mandatory retirement effective date.
//
// Adds the explicit Philippine calendar date on which a confirmed mandatory
// retirement becomes effective. The retirement separation job only processes
// active official personnel whose date is today or in the past; date_of_birth
// and optional 60–64 retirement never trigger the job.
//
// Idempotent: checks information_schema before adding the column or index.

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

async function indexExists(conn, table, index) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND INDEX_NAME = ?`,
    [table, index]
  );
  return rows[0].cnt > 0;
}

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: mandatory retirement effective date...');

    if (!(await columnExists(conn, 'personnel', 'mandatory_retirement_effective_date'))) {
      await conn.query(
        `ALTER TABLE personnel
         ADD COLUMN mandatory_retirement_effective_date DATE NULL DEFAULT NULL
         AFTER employment_type`
      );
      console.log('Column personnel.mandatory_retirement_effective_date added.');
    } else {
      console.log('Column personnel.mandatory_retirement_effective_date already exists — skipped.');
    }

    if (!(await indexExists(conn, 'personnel', 'idx_personnel_mandatory_retirement_effective_date'))) {
      await conn.query(
        `ALTER TABLE personnel
         ADD KEY idx_personnel_mandatory_retirement_effective_date (mandatory_retirement_effective_date)`
      );
      console.log('Index idx_personnel_mandatory_retirement_effective_date created.');
    } else {
      console.log('Index idx_personnel_mandatory_retirement_effective_date already exists — skipped.');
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
