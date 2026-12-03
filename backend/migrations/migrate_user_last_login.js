require('dotenv').config({ path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env.local' });
const { pool } = require('../config/db');

async function run() {
  const [cols] = await pool.query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'last_login_at'"
  );
  if (cols.length === 0) {
    await pool.execute('ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL');
    console.log('Added last_login_at column.');
  } else {
    console.log('last_login_at column already exists.');
  }
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});