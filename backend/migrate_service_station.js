const { pool } = require('./config/db');

async function migrate() {
  const conn = await pool.getConnection();
  try {
    console.log('Starting migration: adding station_name to service_record...');
    
    // Add column
    await conn.query(`
      ALTER TABLE service_record 
      ADD COLUMN station_name VARCHAR(255) DEFAULT NULL AFTER place_of_assignment_id
    `);
    console.log('Column station_name added.');

    // Migrate data
    await conn.query(`
      UPDATE service_record sr
      LEFT JOIN place_assignment pa ON pa.place_assignment_id = sr.place_of_assignment_id
      SET sr.station_name = pa.place_name
    `);
    console.log('Data migrated.');

    console.log('Migration successful.');
  } catch (err) {
    console.error('Migration failed:', err.message);
  } finally {
    conn.release();
    process.exit();
  }
}

migrate();
