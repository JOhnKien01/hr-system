// Temporary demo account while auth is being developed/tested.
//
//   node scripts/createDemoUser.js [email] [password]
//
// Defaults: demo@gmail.com / Admin123!
// The account is real and lives in the users table (verified, role=admin).
// Delete this script (and the row: DELETE FROM users WHERE email='demo@gmail.com')
// before going anywhere near production.

const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local') });
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

const EMAIL = process.env.DEMO_EMAIL || process.argv[2] || 'demo@gmail.com';
// Meets the same password policy the registration API enforces.
const PASSWORD = process.env.DEMO_PASSWORD || process.argv[3] || 'Admin123!';

(async () => {
  if (!/^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[@#$%^&*!]).{8,}$/.test(PASSWORD)) {
    console.error('Password must meet the registration policy (8+ chars, upper/lower/number/special).');
    process.exit(1);
  }

  const hash = await bcrypt.hash(PASSWORD, 10);
  console.log('Demo credentials:', EMAIL, '/', PASSWORD, '(change this before any real use)');

  await pool.execute('DELETE FROM users WHERE google_id = ?', ['demo']);
  await pool.execute(
    `INSERT INTO users (google_id, email, name, password_hash, role, status, email_verified)
     VALUES ('demo', ?, 'Demo Admin', ?, 'admin', 'active', 1)`,
    [EMAIL, hash]
  );

  const [rows] = await pool.execute('SELECT id, email, role, email_verified FROM users WHERE google_id = ?', ['demo']);
  console.log('Seeded demo user:', JSON.stringify(rows[0]));
  await pool.end();
  process.exit(0);
})();
