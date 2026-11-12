// Adds a structured personnel action type to service_record and backfills
// existing rows from their legacy separation-cause text. Idempotent.
//
// Run from backend/: node migrations/migrate_service_record_personnel_action_type.js

const pool = require('../config/db').pool;

const ACTIONS = ['APPOINTMENT', 'PROMOTION', 'STEP_INCREMENT', 'REASSIGNMENT', 'TRANSFER', 'SEPARATION', 'OTHER'];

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
    if (!(await columnExists('service_record', 'personnel_action_type'))) {
      await pool.query(`
        ALTER TABLE service_record
          ADD COLUMN personnel_action_type ENUM(${ACTIONS.map((a) => `'${a}'`).join(',')}) NULL
            AFTER separation_cause
      `);
    }

    // One-time legacy backfill. New writes always set the column explicitly.
    await pool.query(`
      UPDATE service_record
         SET personnel_action_type = CASE
           WHEN separation_cause = 'Promotion' THEN 'PROMOTION'
           WHEN separation_cause LIKE 'Step Increment (Step %' THEN 'STEP_INCREMENT'
           WHEN separation_cause REGEXP '^[Ss][Tt][Ee][Pp][[:space:]]+[0-9]+$' THEN 'STEP_INCREMENT'
           ELSE 'APPOINTMENT'
         END
       WHERE personnel_action_type IS NULL
    `);

    console.log('service_record personnel_action_type migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
