// Removes abandoned pending registrations.
//
//   node scripts/cleanupPendingRegistrations.js
//
// A registration that was never verified within 24 hours is dropped so the
// address can be registered again from a clean row. Only rows in the explicit
// 'pending_verification' state are touched - verified accounts and every other
// application table are never affected.
const { pool } = require('../config/db');

(async () => {
  try {
    const [result] = await pool.execute(
      "DELETE FROM users WHERE status = 'pending_verification' AND email_verified = 0 AND created_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)"
    );
    console.log(`Removed ${result.affectedRows} abandoned pending registration(s).`);
    await pool.end();
  } catch (err) {
    console.error('cleanup failed:', err.message);
    process.exit(1);
  }
})();
