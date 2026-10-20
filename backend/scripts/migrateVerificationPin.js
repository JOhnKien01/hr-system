const { pool } = require('../config/db');

async function columnExists(table, column) {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

(async () => {
  try {
    const cols = [
      ['verification_code_hash', 'CHAR(64) NULL DEFAULT NULL AFTER verification_token_hash'],
      ['verification_code_expires_at', 'DATETIME NULL DEFAULT NULL AFTER verification_code_hash'],
      ['verification_attempts', 'INT NOT NULL DEFAULT 0 AFTER verification_code_expires_at'],
      ['verification_resend_count', 'INT NOT NULL DEFAULT 0 AFTER verification_attempts'],
      ['verification_last_sent_at', 'DATETIME NULL DEFAULT NULL AFTER verification_resend_count'],
    ];
    for (const [name, def] of cols) {
      if (!(await columnExists('users', name))) {
        await pool.execute(`ALTER TABLE users ADD COLUMN ${name} ${def}`);
        console.log(`Column users.${name} added.`);
      } else {
        console.log(`Column users.${name} already exists — skipped.`);
      }
    }
    await pool.end();
    console.log('migration done');
  } catch (e) {
    console.error('migration failed:', e.message);
    process.exit(1);
  }
})();
