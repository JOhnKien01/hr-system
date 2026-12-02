// backend/migrations/migrate_suspension_status.js
//
// Persists a suspension's lifecycle state so the Suspension tab and the
// Service Record read ONE stored value instead of re-deriving it, and so the
// hourly suspension-end sweep can close a term without an administrator
// touching the record.
//
//   status      ACTIVE  created here, term not finished yet (or legacy NULL)
//               SERVED  the term elapsed — automatic completion or a manual
//                       "Completed Suspension"
//               LIFTED  lifted early; `removed_on` is the actual lift date
//   removed_on  the calendar date the suspension stopped applying (NULL while
//               live). A DATE, not a timestamp, so a timezone conversion can
//               never shift the business date.
//
// `removed_at` / `removal_action` keep their existing meaning, and records
// with status NULL keep working through the UI's date-based derivation.
//
// Idempotent. Run from backend/: node migrations/migrate_suspension_status.js
//
// Existing removed rows are backfilled from their recorded action; live rows
// are left NULL so the sweep records their terminal state on the correct
// business date rather than this migration guessing one.

const pool = require('../config/db').pool;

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
    if (!(await columnExists('personnel_suspension', 'status'))) {
      await pool.query(`
        ALTER TABLE personnel_suspension
          ADD COLUMN status ENUM('ACTIVE','SERVED','LIFTED') NULL
            AFTER removed_at
      `);
      console.log('personnel_suspension.status added.');
    }

    if (!(await columnExists('personnel_suspension', 'removed_on'))) {
      await pool.query(`
        ALTER TABLE personnel_suspension
          ADD COLUMN removed_on DATE NULL AFTER status
      `);
      console.log('personnel_suspension.removed_on added.');
    }

    const [backfill] = await pool.query(`
      UPDATE personnel_suspension
         SET removed_on = COALESCE(removed_on, DATE(removed_at)),
             status = COALESCE(
               status,
               IF(removal_action = 'LIFTED', 'LIFTED', 'SERVED')
             )
       WHERE removed_at IS NOT NULL
    `);
    if (backfill.affectedRows) {
      console.log(`Backfilled ${backfill.affectedRows} already-removed suspension row(s).`);
    }

    console.log('personnel_suspension status migration complete.');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
