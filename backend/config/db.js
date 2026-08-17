// config/db.js
const fs = require('fs');
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const mysql = require('mysql2/promise');

const poolConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
};

// Only add SSL if a CA cert path is provided (i.e. connecting to Aiven)
if (process.env.DB_SSL_CA) {
  poolConfig.ssl = {
    ca: fs.readFileSync(process.env.DB_SSL_CA),
  };
}

const pool = mysql.createPool(poolConfig);

async function testConnection() {
  try {
    const conn = await pool.getConnection();
    console.log('✅ Connected to MySQL database:', process.env.DB_NAME, `(${process.env.DB_HOST})`);
    conn.release();
  } catch (err) {
    console.error('❌ Connection failed:', err.message);
  }
}

module.exports = { pool, testConnection };