const { pool } = require('../config/db');

// Adds 'pending_verification' to the users.status enum so a registration can
// sit in an explicit pending state until the PIN is validated. Purely
// additive: existing 'active' / 'inactive' rows keep their value.
(async () => {
  try {
    const [rows] = await pool.execute("SHOW COLUMNS FROM users LIKE 'status'");
    const type = rows[0] && rows[0].Type;
    if (!type) throw new Error('users.status column not found');
    if (type.includes('pending_verification')) {
      console.log('status enum already has pending_verification — skipped.');
    } else {
      await pool.execute("ALTER TABLE users MODIFY status ENUM('active','inactive','pending_verification') NOT NULL DEFAULT 'active'");
      console.log('users.status enum now: active | inactive | pending_verification');
    }
    await pool.end();
  } catch (e) {
    console.error('migration failed:', e.message);
    process.exit(1);
  }
})();
