require('dotenv').config();
const { pool } = require('./config/db');
(async () => {
  const [cols] = await pool.query("SHOW COLUMNS FROM plantilla_information");
  console.log(JSON.stringify(cols, null, 2));
  const [cnt] = await pool.query("SELECT COUNT(*) c FROM plantilla_information");
  console.log('count', cnt);
  await pool.end();
})();