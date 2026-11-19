// backend/scripts/reconcileSuspensionMirrors.js
//
// One-off maintenance tool: repairs service-record inconsistencies caused by
// the previous suspension sync (before removeSuspension cleaned up its mirror
// and before the personnel_suspension.service_record_id link was enforced
// everywhere).
//
// What it repairs (each via the RELIABLE link column — never dates or text):
//   1. A soft-removed suspension that still holds service_record_id: the
//      linked entry exists only because of that suspension, so it is deleted
//      and the link columns cleared.
//   2. A live suspension whose service_record_id points at a row that no
//      longer exists (dangling link): the link columns are cleared.
//
// What it only REPORTS (never deletes — no reliable relationship, so fixing
// it would mean guessing):
//   3. Suspension-like service-record rows (cause or designation contains
//      "suspen…") not linked to any suspension, whose date_from matches a
//      suspension of the same employee — possible duplicates or orphans.
//
// Usage:
//   node scripts/reconcileSuspensionMirrors.js             # dry-run report
//   node scripts/reconcileSuspensionMirrors.js --apply     # execute repairs
//
// Every repair is wrapped in one transaction per suspension and logged.

const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.join(__dirname, '..', '.env.local'), quiet: true });
const { pool } = require('../config/db');

const APPLY = process.argv.includes('--apply');

async function main() {
  console.log(`reconcileSuspensionMirrors — mode: ${APPLY ? 'APPLY' : 'DRY-RUN (use --apply to execute)'}\n`);

  const connection = await pool.getConnection();
  let repaired = 0;
  let flagged = 0;

  try {
    // ── 1. Removed suspensions still holding a service-record link ────────
    const [removedLinked] = await connection.query(
      `SELECT suspension_id, personnel_id, service_record_id,
              DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date
       FROM personnel_suspension
       WHERE removed_at IS NOT NULL AND service_record_id IS NOT NULL`
    );
    for (const row of removedLinked) {
      const [[target]] = await connection.query(
        'SELECT service_record_id, is_original_appointment FROM service_record WHERE service_record_id = ?',
        [row.service_record_id]
      );
      console.log(`[repair] suspension #${row.suspension_id} (employee ${row.personnel_id}, ` +
        `${row.start_date} → ${row.end_date || 'ongoing'}) is REMOVED but service_record ` +
        `#${row.service_record_id} still exists${target ? '' : ' (already gone — link only)'}`);
      if (APPLY) {
        await connection.beginTransaction();
        try {
          // An Original Appointment is never deleted: a suspension may have
          // adopted an existing OA row, which is the employee's history.
          const protectedOA = target && Number(target.is_original_appointment);
          if (target && !protectedOA) {
            await connection.query(
              'DELETE FROM service_record WHERE service_record_id = ?',
              [row.service_record_id]
            );
          }
          await connection.query(
            'UPDATE personnel_suspension SET service_record_id = NULL, mirror_created = 0 WHERE suspension_id = ?',
            [row.suspension_id]
          );
          await connection.commit();
          repaired += 1;
          console.log(protectedOA
            ? `         → Original Appointment preserved, link cleared`
            : `         → mirror deleted, link cleared`);
        } catch (err) {
          await connection.rollback();
          console.log(`         → FAILED, rolled back: ${err.message}`);
        }
      }
    }

    // ── 2. Dangling links (live suspension → missing service_record row) ──
    const [dangling] = await connection.query(
      `SELECT s.suspension_id, s.personnel_id, s.service_record_id
       FROM personnel_suspension s
       LEFT JOIN service_record sr ON sr.service_record_id = s.service_record_id
       WHERE s.removed_at IS NULL AND s.service_record_id IS NOT NULL
         AND sr.service_record_id IS NULL`
    );
    for (const row of dangling) {
      console.log(`[repair] suspension #${row.suspension_id} (employee ${row.personnel_id}) ` +
        `links to missing service_record #${row.service_record_id} — clearing link columns`);
      if (APPLY) {
        await connection.query(
          'UPDATE personnel_suspension SET service_record_id = NULL, mirror_created = 0 WHERE suspension_id = ?',
          [row.suspension_id]
        );
        repaired += 1;
        console.log(`         → link cleared`);
      }
    }

    // ── 3. REPORT ONLY: suspension-like rows sharing a start date with a ──
    // suspension of the same employee but NOT linked to any suspension.
    const [suspects] = await connection.query(
      `SELECT sr.service_record_id, sr.date_from,
              NULLIF(TRIM(sr.separation_cause), '') AS cause_text,
              NULLIF(TRIM(sr.designation), '') AS designation_text,
              oe.personnel_id,
              (SELECT suspension_id FROM personnel_suspension s
               WHERE s.personnel_id = oe.personnel_id
                 AND s.service_record_id IS NULL
                 AND DATE_FORMAT(s.suspension_start, '%Y-%m-%d') =
                     DATE_FORMAT(sr.date_from, '%Y-%m-%d')
               LIMIT 1) AS candidate_suspension_id
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       WHERE (sr.separation_cause LIKE '%suspen%' OR sr.designation LIKE '%suspen%')
         AND sr.service_record_id NOT IN (
           SELECT service_record_id FROM personnel_suspension WHERE service_record_id IS NOT NULL
         )
         AND EXISTS (
           SELECT 1 FROM personnel_suspension s2
           WHERE s2.personnel_id = oe.personnel_id
             AND s2.service_record_id IS NULL
             AND DATE_FORMAT(s2.suspension_start, '%Y-%m-%d') =
                 DATE_FORMAT(sr.date_from, '%Y-%m-%d')
         )`
    );
    for (const row of suspects) {
      flagged += 1;
      console.log(`[review] service_record #${row.service_record_id} (employee ${row.personnel_id}, ` +
        `date_from ${row.date_from ? String(row.date_from).slice(0, 10) : 'NULL'}) looks suspension-like ` +
        `but is NOT linked; candidate suspension #${row.candidate_suspension_id}. ` +
        `Verify manually — this script does not guess.`);
    }

    console.log(`\nSummary: ${APPLY ? 'repaired' : 'would repair'} ${repaired} link issue(s); ` +
      `${flagged} row(s) flagged for manual review.`);
  } finally {
    connection.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('reconcile failed:', err);
  process.exit(1);
});
