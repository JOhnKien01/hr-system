const { pool } = require('../config/db');

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: employment_status Coterminous...');

    await conn.query(
      `INSERT INTO employment_statuses (status_initial, status_name)
       SELECT 'CO', 'Coterminous'
       WHERE NOT EXISTS (
         SELECT 1 FROM employment_statuses WHERE LOWER(TRIM(status_name)) = 'coterminous'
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