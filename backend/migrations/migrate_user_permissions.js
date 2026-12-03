require('dotenv').config({ path: process.env.NODE_ENV === 'test' ? '.env.test' : '.env.local' });
const { pool } = require('../config/db');

async function run() {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS user_permissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      module VARCHAR(64) NOT NULL,
      action VARCHAR(32) NOT NULL,
      allowed TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_user_permissions_user_module_action (user_id, module, action),
      CONSTRAINT fk_user_permissions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  console.log('user_permissions table ensured.');
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});