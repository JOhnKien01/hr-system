const pool = require('./config/db');

console.log('pool methods:', Object.getOwnPropertyNames(pool).filter(k => typeof pool[k] === 'function'));

pool.execute('CREATE TABLE IF NOT EXISTS users (id INT AUTO_INCREMENT PRIMARY KEY, google_id VARCHAR(255), email VARCHAR(255) UNIQUE NOT NULL, name VARCHAR(255), picture VARCHAR(500), status ENUM("active", "inactive") DEFAULT "active", created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)')
  .then(([rows]) => {
    console.log('Users table created/verified:', rows);
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error creating users table:', err);
    process.exit(1);
  });