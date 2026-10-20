const { pool } = require('../config/db');

(async () => {
  const [r] = await pool.execute(
    "DELETE FROM users WHERE email LIKE 'e2e-%' OR email LIKE 'proxy-%' OR email LIKE 'dbg%' OR email LIKE 'demo-pipe%'"
  );
  console.log('cleaned test rows:', r.affectedRows);
  await pool.end();
})();
