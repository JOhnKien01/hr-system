// Promotes one existing account to administrator (database recovery aid).
//
//   node scripts/promoteAdmin.js <email>
//
// Use only when the database has active accounts but no administrator left
// (for example an installation upgraded from a build where registration always
// wrote role='user'). The password, status and every other column are left
// alone, so the account signs in with its existing credentials. A fresh
// installation does not need this: the first registration is made an admin
// automatically. There is deliberately no HTTP endpoint for it.
const { pool } = require('../config/db');

const email = process.argv[2]?.trim().toLowerCase();

(async () => {
  if (!email) {
    console.error('Usage: node scripts/promoteAdmin.js <email>');
    process.exit(1);
  }

  try {
    const [rows] = await pool.execute(
      'SELECT id, email, role, status, email_verified FROM users WHERE email = ?',
      [email]
    );
    const user = rows[0];
    if (!user) {
      console.error(`No user found for email: ${email}`);
      await pool.end();
      process.exit(1);
    }

    await pool.execute("UPDATE users SET role = 'admin', updated_at = NOW() WHERE id = ?", [user.id]);
    console.log(`Promoted ${user.email} (id ${user.id}) from '${user.role}' to 'admin'.`);
    if (user.status !== 'active' || (user.email_verified !== 1 && user.email_verified !== true)) {
      console.log(`Note: this account is status='${user.status}', email_verified=${user.email_verified} — activate/verify it before signing in.`);
    }
    await pool.end();
  } catch (err) {
    console.error('promote failed:', err.message);
    process.exit(1);
  }
})();
