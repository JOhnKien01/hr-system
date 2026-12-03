const mysql = require('mysql2/promise');
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  try {
    const [cols] = await conn.execute(
      "SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'",
      [process.env.DB_NAME]
    );
    const current = cols[0]?.COLUMN_TYPE || '';
    if (!current.includes("'hr_officer'") || !current.includes("'staff'")) {
      await conn.execute(
        "ALTER TABLE users MODIFY COLUMN role ENUM('user','admin','hr_officer','staff') NOT NULL DEFAULT 'user'"
      );
      console.log('Updated users.role enum.');
    } else {
      console.log('users.role enum already includes new roles.');
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});