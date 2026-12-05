require('dotenv').config({ path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env.local' });
const { pool } = require('../config/db');

async function run() {
  const [cols] = await pool.query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'current_session_id'"
  );
  if (cols.length === 0) {
    await pool.execute('ALTER TABLE users ADD COLUMN current_session_id VARCHAR(64) NULL');
    console.log('Added current_session_id column.');
  } else {
    console.log('current_session_id column already exists.');
  }
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});