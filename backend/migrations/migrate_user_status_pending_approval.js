const mysql = require('mysql2/promise');
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });

// Adds the 'pending_approval' value to users.status. A self-registered account
// now waits for an administrator after email verification instead of becoming
// active on its own. Idempotent: an already-wide enum is left untouched.
async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  try {
    const [cols] = await conn.execute(
      "SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'status'",
      [process.env.DB_NAME]
    );
    const current = cols[0]?.COLUMN_TYPE || '';
    if (!current.includes("'pending_approval'")) {
      await conn.execute(
        "ALTER TABLE users MODIFY COLUMN status ENUM('active','inactive','pending_verification','pending_approval') NOT NULL DEFAULT 'active'"
      );
      console.log('Updated users.status enum with pending_approval.');
    } else {
      console.log('users.status enum already includes pending_approval.');
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
