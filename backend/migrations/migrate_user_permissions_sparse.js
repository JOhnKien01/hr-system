require('dotenv').config({ path: process.env.ENV_FILE || (process.env.NODE_ENV === 'test' ? '.env.test' : '.env.local') });
const { pool } = require('../config/db');

// One-time cleanup: both roles ('admin' and 'user') currently default to FULL
// access for every module/action (see backend/utils/permissions.js ROLE_LEVELS),
// so any user_permissions row with allowed = 1 is redundant with the role
// default and can be removed without changing effective permissions.
// Rows with allowed = 0 are genuine restrictions and are preserved.
// Idempotent: safe to re-run; only deletes redundant rows.
async function run() {
  const [result] = await pool.execute(
    "DELETE FROM user_permissions WHERE allowed = 1"
  );
  console.log(`user_permissions sparse cleanup: removed ${result.affectedRows} redundant (allowed=1) rows.`);
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});