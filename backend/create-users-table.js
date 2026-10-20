async function main() {
  // Via the shared env-driven pool — hardcoded DB credentials never belong in
  // source files; they live in .env.local (untracked).
  const { pool } = require('./config/db');

  const sql = `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    google_id VARCHAR(255) UNIQUE,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255),
    picture VARCHAR(500),
    status ENUM('active', 'inactive') DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`;

  try {
    const [rows] = await pool.query(sql);
    console.log('Users table created/verified');
    pool.end();
  } catch (err) {
    console.error('Error creating users table:', err.message);
    pool.end();
    process.exit(1);
  }
}

main();