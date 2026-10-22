// Adds the Account Settings profile columns to `users` and creates the
// pending login-email-change table. Idempotent — safe to run more than once.
//
//   node scripts/migrateAccountProfiles.js
const { pool } = require('../config/db');

const COLUMNS = [
  ['first_name', 'VARCHAR(100) NULL'],
  ['middle_name', 'VARCHAR(100) NULL'],
  ['last_name', 'VARCHAR(100) NULL'],
  ['user_name', 'VARCHAR(100) NULL'],
  ['phone', 'VARCHAR(30) NULL'],
  ['position', 'VARCHAR(150) NULL'],
  ['office', 'VARCHAR(150) NULL'],
];

async function main() {
  const [existing] = await pool.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'`
  );
  const have = new Set(existing.map((row) => row.COLUMN_NAME));

  for (const [name, type] of COLUMNS) {
    if (have.has(name)) continue;
    await pool.query(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
    console.log(`added users.${name}`);
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS pending_email_changes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      new_email VARCHAR(255) NOT NULL,
      token_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_pending_user (user_id),
      UNIQUE KEY uniq_pending_token (token_hash),
      CONSTRAINT fk_pending_email_user FOREIGN KEY (user_id)
        REFERENCES users(id) ON DELETE CASCADE
    )
  `);
  console.log('pending_email_changes ready');
  await pool.end();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
