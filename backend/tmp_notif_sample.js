const { pool } = require('./config/db');
(async () => {
  try {
    const [r] = await pool.query('SELECT notification_id, type, title, description, related_personnel_id, message FROM notifications LIMIT 8');
    console.log(JSON.stringify(r, null, 1));
  } catch (e) { console.error('ERR', e.message); }
  finally { await pool.end(); }
})();
