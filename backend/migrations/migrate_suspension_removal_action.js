// Adds the recorded soft-remove action to personnel_suspension so the
// Suspension tab can show Served vs Lifted without guessing from dates.
// Idempotent. Run from backend/: node migrations/migrate_suspension_removal_action.js
//
// Existing removed rows keep NULL (the old API never received an action);
// the UI treats those as Served rather than inferring an action from dates.

const pool = require('../config/db').pool;

const ACTIONS = ['COMPLETED', 'LIFTED'];

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].n > 0;
}

(async () => {
  try {
    if (!(await columnExists('personnel_suspension', 'removal_action'))) {
      await pool.query(`
        ALTER TABLE personnel_suspension
          ADD COLUMN removal_action ENUM(${ACTIONS.map((a) => `'${a}'`).join(',')}) NULL
            AFTER removed_at
      `);
    }

    console.log('personnel_suspension removal_action migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
