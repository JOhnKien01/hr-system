const { pool } = require('../config/db');

// Migration: ensure the "Contractual" employment status exists in the lookup
// table. Idempotent: inserts only when no row with that name is present, so
// re-running never creates duplicates and never hardcodes an id.

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: employment_status Contractual...');

    await conn.query(
      `INSERT INTO employment_statuses (status_initial, status_name)
       SELECT 'C', 'Contractual'
       WHERE NOT EXISTS (
         SELECT 1 FROM employment_statuses WHERE LOWER(TRIM(status_name)) = 'contractual'
       )`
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