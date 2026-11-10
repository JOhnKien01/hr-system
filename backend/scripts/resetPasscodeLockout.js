// Resets the Security Passcode lockout for one account (dev/testing aid).
//
//   node scripts/resetPasscodeLockout.js <email>
//
// Clears security_passcode_failed_attempts and security_passcode_locked_until
// so the unlock screen can be tested again without waiting out the 15-minute
// lock. Touches only that user's lockout columns — the passcode hash, session
// state, and every other record are left alone. This is a local CLI utility
// (requires database access); there is deliberately no HTTP endpoint for it.
const { pool } = require('../config/db');

const email = process.argv[2]?.trim();

(async () => {
  if (!email) {
    console.error('Usage: node scripts/resetPasscodeLockout.js <email>');
    process.exit(1);
  }

  try {
    const [rows] = await pool.execute(
      `SELECT id, email, security_passcode_failed_attempts, security_passcode_locked_until
         FROM users
        WHERE email = ?`,
      [email]
    );
    const user = rows[0];
    if (!user) {
      console.error(`No user found for email: ${email}`);
      await pool.end();
      process.exit(1);
    }

    console.log(
      `Before: failed attempts = ${user.security_passcode_failed_attempts}, locked until = ${user.security_passcode_locked_until ?? '(not locked)'}`
    );

    await pool.execute(
      'UPDATE users SET security_passcode_failed_attempts = 0, security_passcode_locked_until = NULL WHERE id = ?',
      [user.id]
    );

    console.log(`Lockout reset for ${email}. The account can verify again immediately.`);
    await pool.end();
  } catch (err) {
    console.error('reset failed:', err.message);
    process.exit(1);
  }
})();
