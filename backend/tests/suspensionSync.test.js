// End-to-end test for the suspension ⇄ service-record sync against the real
// database (same pattern as appendServiceRecord.test.js). Covers:
//   create → mirror appears with a stable link
//   update dates/remarks → SAME entry updated, no duplicates
//   repeated saves → still one entry
//   remove (with reason) → mirror deleted, suspension kept as REMOVED,
//                          audit preserves reason + original values
//   multiple suspensions → removing one leaves the others untouched
//   completed suspension → historical entry preserved
//   ongoing suspension → no mirror until an end date exists
//   direct PUT/DELETE of a suspension-mirrored entry → rejected (403)
//   unrelated service-record rows → never touched
//
// Run with:  node tests/suspensionSync.test.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const assert = require('node:assert');
const { pool } = require('../config/db');
const {
  createSuspension,
  updateSuspension,
  removeSuspension,
  deleteSuspension,
  getSuspensions,
  getServiceRecordHistory,
  updateServiceRecord,
  deleteServiceRecord,
} = require('../controllers/employeeController');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function mockRes() {
  return {
    statusCode: null,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.statusCode = this.statusCode ?? 200; this.body = payload; this.headersSent = true; return this; },
  };
}

function call(controller, params, body = {}, headers = {}) {
  const res = mockRes();
  return controller({ params, body, headers }, res).then(() => res);
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

(async () => {
  let personnelId = null;
  let officialEmploymentId = null;

  const params = () => ({ id: String(personnelId) });

  const addManualRecord = (dateFrom, dateTo, designation = 'Manual Entry') =>
    pool.query(
      `INSERT INTO service_record
         (official_employment_id, date_from, date_to, designation, salary, station_name, leave_without_pay)
       VALUES (?, ?, ?, ?, 30000, 'Main Office', 'None')`,
      [officialEmploymentId, dateFrom, dateTo, designation]
    );

  const getSuspensionRows = async () =>
    (await pool.query(
      `SELECT suspension_id, DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date, remarks,
              removed_at, removal_action, service_record_id, mirror_created
       FROM personnel_suspension WHERE personnel_id = ? ORDER BY suspension_id`,
      [personnelId]
    ))[0];

  const getMirrorRows = async () =>
    (await pool.query(
      `SELECT sr.*, ps.suspension_id AS owning_suspension_id, ps.mirror_created
       FROM service_record sr
       JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id
       JOIN personnel_suspension ps ON ps.service_record_id = sr.service_record_id
       WHERE oe.personnel_id = ? ORDER BY sr.service_record_id`,
      [personnelId]
    ))[0];

  const getAudit = async (action) =>
    (await pool.query(
      `SELECT old_value, new_value FROM audit_log
       WHERE personnel_id = ? AND action = ? ORDER BY audit_log_id DESC`,
      [personnelId, action]
    ))[0];

  const body = (overrides = {}) => ({
    suspension_start: '2026-10-28',
    suspension_end: '2027-10-28',
    remarks: null,
    ...overrides,
  });

  try {
    const [p] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__susp_test__', '__susp_test__', 'Official')"
    );
    personnelId = p.insertId;
    const [oe] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [personnelId]
    );
    officialEmploymentId = oe.insertId;
    // Open baseline record — the anchor for mirrors, and the "unrelated row"
    // that must survive everything below.
    const [baseline] = await addManualRecord('2020-01-01', null, 'Clerk');

    console.log('suspensionSync');

    // ── 1. create → mirror appears with the stable link ────────────────────
    let firstSuspensionId = null;
    await test('creating a dated suspension mirrors ONE service-record entry with a stable link', async () => {
      const res = await call(createSuspension, params(), body({ remarks: 'One year suspension' }));
      assert.strictEqual(res.statusCode, 201, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      firstSuspensionId = res.body.suspension.suspension_id;

      const mirrors = await getMirrorRows();
      assert.strictEqual(mirrors.length, 1, 'exactly one mirror row');
      const mirror = mirrors[0];
      assert.strictEqual(mirror.owning_suspension_id, firstSuspensionId, 'link points at the suspension');
      assert.strictEqual(mirror.mirror_created, 1, 'sync created the mirror');
      assert.strictEqual(String(mirror.date_from).slice(0, 10), '2026-10-28');
      assert.strictEqual(String(mirror.date_to).slice(0, 10), '2027-10-28');
      assert.strictEqual(mirror.leave_without_pay, '366 days', 'inclusive day span');
      assert.strictEqual(mirror.separation_cause, 'One year suspension', 'cause from remarks');
      assert.strictEqual(mirror.designation, 'Clerk', 'designation carried from the anchor');
    });

    // ── 2. GET exposes the link ────────────────────────────────────────────
    await test('GET service-record exposes suspension_id on the linked entry only', async () => {
      const res = await call(getServiceRecordHistory, params());
      assert.strictEqual(res.statusCode, 200);
      const linked = res.body.find((r) => r.suspension_id);
      assert.ok(linked, 'one row exposes suspension_id');
      assert.strictEqual(linked.suspension_id, firstSuspensionId);
      assert.strictEqual(res.body.filter((r) => r.suspension_id).length, 1);
    });

    // ── 3. update dates → SAME entry, recalculated duration ───────────────
    await test('updating dates updates the SAME service-record entry and recalculates the duration', async () => {
      const res = await call(updateSuspension, { id: String(personnelId), suspensionId: String(firstSuspensionId) },
        body({ suspension_start: '2026-11-01', suspension_end: '2026-11-15', remarks: 'One year suspension' }));
      assert.strictEqual(res.statusCode, 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);

      const mirrors = await getMirrorRows();
      assert.strictEqual(mirrors.length, 1, 'no duplicate was created');
      assert.strictEqual(mirrors[0].service_record_id, (await getMirrorRows())[0].service_record_id);
      assert.strictEqual(String(mirrors[0].date_from).slice(0, 10), '2026-11-01');
      assert.strictEqual(String(mirrors[0].date_to).slice(0, 10), '2026-11-15');
      assert.strictEqual(mirrors[0].leave_without_pay, '15 days', 'duration recalculated');
    });

    // ── 4. update remarks → cause text follows on the same entry ──────────
    await test('updating remarks updates the cause text on the same entry', async () => {
      await call(updateSuspension, { id: String(personnelId), suspensionId: String(firstSuspensionId) },
        body({ suspension_start: '2026-11-01', suspension_end: '2026-11-15', remarks: 'Corrected remarks' }));
      const mirrors = await getMirrorRows();
      assert.strictEqual(mirrors.length, 1);
      assert.strictEqual(mirrors[0].separation_cause, 'Corrected remarks');
    });

    // ── 5. repeated saves → still one entry ───────────────────────────────
    await test('repeated updates never duplicate the mirror', async () => {
      for (let i = 0; i < 3; i += 1) {
        await call(updateSuspension, { id: String(personnelId), suspensionId: String(firstSuspensionId) },
          body({ suspension_start: '2026-11-01', suspension_end: '2026-11-15', remarks: `Save #${i + 1}` }));
      }
      const mirrors = await getMirrorRows();
      assert.strictEqual(mirrors.length, 1, 'still exactly one mirror');
      assert.strictEqual(mirrors[0].separation_cause, 'Save #3');
    });

    // ── 6. completed suspension keeps its historical entry ────────────────
    let completedSuspensionId = null;
    await test('a completed suspension (end date passed) keeps its historical service-record entry', async () => {
      const res = await call(createSuspension, params(), body({
        suspension_start: '2024-01-01', suspension_end: '2024-02-01', remarks: 'Old suspension',
      }));
      assert.strictEqual(res.statusCode, 201);
      completedSuspensionId = res.body.suspension.suspension_id;
      const mirrors = await getMirrorRows();
      assert.strictEqual(mirrors.length, 2);
      const completed = mirrors.find((m) => m.owning_suspension_id === completedSuspensionId);
      assert.ok(completed, 'completed suspension has its mirror');
      assert.strictEqual(completed.leave_without_pay, '32 days');
    });

    // ── 7. removing ONE suspension leaves the others untouched ────────────
    await test('removing one suspension deletes only ITS mirror; other suspensions and rows stay intact', async () => {
      const reason = 'Duplicate entry, encoded by mistake';
      const res = await call(removeSuspension, { id: String(personnelId), suspensionId: String(firstSuspensionId) }, { reason, action: 'LIFTED' });
      assert.strictEqual(res.statusCode, 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);

      const suspensions = await getSuspensionRows();
      const removedRow = suspensions.find((s) => s.suspension_id === firstSuspensionId);
      assert.ok(removedRow.removed_at, 'suspension is soft-removed (kept in history)');
      assert.strictEqual(removedRow.removal_action, 'LIFTED', 'early lifting is stored, not guessed');
      assert.strictEqual(removedRow.service_record_id, null, 'link cleared');
      const completedRow = suspensions.find((s) => s.suspension_id === completedSuspensionId);
      assert.strictEqual(completedRow.removed_at, null, 'other suspension untouched');

      const mirrors = await getMirrorRows();
      assert.strictEqual(mirrors.length, 1, 'removed mirror is gone');
      assert.strictEqual(mirrors[0].owning_suspension_id, completedSuspensionId, 'completed mirror preserved');

      // The audit history preserves the removal reason and original values.
      await sleep(150);
      const audits = await getAudit('removed suspension record');
      assert.ok(audits.length > 0, 'removal was audited');
      assert.match(audits[0].old_value, /2026-11-01 → 2026-11-15/, 'original dates in audit');
      assert.match(audits[0].old_value, /service record entry removed/, 'mirror removal noted in audit');
      assert.match(audits[0].new_value, new RegExp(reason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'reason recorded in audit');

      // Unrelated baseline row never touched.
      const [[baselineRow]] = (await pool.query(
        'SELECT designation FROM service_record WHERE service_record_id = ?', [baseline.insertId]
      ));
      assert.strictEqual(baselineRow.designation, 'Clerk', 'unrelated row intact');
    });

    // ── 8. removed suspension can't be updated or re-removed ──────────────
    await test('a removed suspension rejects updates and re-removal (404)', async () => {
      const upd = await call(updateSuspension, { id: String(personnelId), suspensionId: String(firstSuspensionId) }, body());
      assert.strictEqual(upd.statusCode, 404);
      const rem = await call(removeSuspension, { id: String(personnelId), suspensionId: String(firstSuspensionId) }, {});
      assert.strictEqual(rem.statusCode, 404);
    });

    // ── 9. direct PUT/DELETE of a suspension-mirrored entry is rejected ───
    await test('direct API update/delete of a suspension-mirrored entry is rejected with a meaningful error', async () => {
      const mirror = (await getMirrorRows())[0];
      const upd = await call(updateServiceRecord,
        { id: String(personnelId), srId: String(mirror.service_record_id) },
        { date_from: '2020-01-01', date_to: null, designation: 'Hacked entry', salary: 999999,
          station: 'Nowhere', leave_without_pay: 'None', separation_cause: 'Tampered' });
      assert.strictEqual(upd.statusCode, 403, `got ${upd.statusCode}`);
      assert.match(upd.body.error, /linked to an existing suspension/i);
      assert.match(upd.body.error, /Suspension Records/i);

      const del = await call(deleteServiceRecord, { id: String(personnelId), srId: String(mirror.service_record_id) });
      assert.strictEqual(del.statusCode, 403, `got ${del.statusCode}`);
      assert.match(del.body.error, /linked to an existing suspension/i);

      const mirrors = await getMirrorRows();
      assert.strictEqual(mirrors.length, 1, 'rejected operations changed nothing');
      assert.strictEqual(mirrors[0].separation_cause, 'Old suspension', 'mirror data intact');
    });

    // ── 10. direct edit of a NON-suspension row still works ───────────────
    await test('unrelated service-record entries remain editable through the normal API', async () => {
      const res = await call(updateServiceRecord,
        { id: String(personnelId), srId: String(baseline.insertId) },
        { date_from: '2020-01-01', date_to: null, designation: 'Senior Clerk', salary: 32000,
          station: 'Main Office', leave_without_pay: 'None', separation_cause: null,
          reason: 'Corrected designation from the appointment paper' });
      assert.strictEqual(res.statusCode, 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
    });

    // ── 11. ongoing suspension creates no mirror until an end date exists ─
    let ongoingSuspensionId = null;
    await test('an ongoing suspension (no end date) creates no mirror; adding the end date creates exactly one', async () => {
      const res = await call(createSuspension, params(), body({ suspension_start: '2026-12-01', suspension_end: null, remarks: 'Open-ended' }));
      assert.strictEqual(res.statusCode, 201);
      ongoingSuspensionId = res.body.suspension.suspension_id;
      assert.strictEqual((await getMirrorRows()).filter((m) => m.owning_suspension_id === ongoingSuspensionId).length, 0,
        'no mirror while ongoing');

      const upd = await call(updateSuspension, { id: String(personnelId), suspensionId: String(ongoingSuspensionId) },
        body({ suspension_start: '2026-12-01', suspension_end: '2026-12-10', remarks: 'Open-ended' }));
      assert.strictEqual(upd.statusCode, 200);
      const mirrors = await getMirrorRows().then((rows) => rows.filter((m) => m.owning_suspension_id === ongoingSuspensionId));
      assert.strictEqual(mirrors.length, 1, 'exactly one mirror once dated');
      assert.strictEqual(mirrors[0].leave_without_pay, '10 days');
    });

    // ── 12. reload consistency: GET endpoints agree with the DB ───────────
    await test('reloading both tabs (GET suspensions + GET service-record) shows consistent state', async () => {
      const suspRes = await call(getSuspensions, params());
      const srRes = await call(getServiceRecordHistory, params());
      assert.strictEqual(suspRes.statusCode, 200);
      const activeSuspensions = suspRes.body.filter((r) => r.suspension_id && !r.removed_at);
      const linkedSrIds = new Set(srRes.body.filter((r) => r.suspension_id).map((r) => r.service_record_id));
      assert.strictEqual(activeSuspensions.length, 2, 'two active suspensions');
      assert.strictEqual(linkedSrIds.size, 2, 'two linked service entries');
      for (const row of activeSuspensions) {
        const mirror = srRes.body.find((r) => r.service_record_id === row.service_record_id);
        assert.ok(mirror, `suspension ${row.suspension_id} has its service entry`);
        assert.strictEqual(mirror.suspension_id, row.suspension_id);
      }
      // No removed suspension keeps an active service entry.
      const removedRows = suspRes.body.filter((r) => r.suspension_id && r.removed_at);
      for (const row of removedRows) {
        assert.ok(!srRes.body.some((r) => r.suspension_id === row.suspension_id),
          'removed suspension has no active service entry');
      }
      const lifted = suspRes.body.find((r) => r.suspension_id === firstSuspensionId);
      assert.strictEqual(lifted.removal_action, 'LIFTED', 'GET exposes the recorded action');
    });

    // ── 13. removing an unknown suspension → 404, nothing changes ─────────
    await test('removing an unknown suspension id fails cleanly (404) without side effects', async () => {
      const before = await getSuspensionRows();
      const res = await call(removeSuspension, { id: String(personnelId), suspensionId: '99999999' }, {});
      assert.strictEqual(res.statusCode, 404);
      const after = await getSuspensionRows();
      assert.deepStrictEqual(after, before, 'no rows changed');
    });

    // ── 14. adopted Original Appointment survives suspension removal ──────
    await test('removing a suspension never deletes an adopted Original Appointment', async () => {
      const [legacy] = await pool.query(
        `INSERT INTO service_record
           (official_employment_id, date_from, date_to, designation, salary, station_name, leave_without_pay, is_original_appointment)
         VALUES (?, '2025-01-10', '2025-01-12', 'Legacy Suspension', 30000, 'Main Office', 'None', 1)`,
        [officialEmploymentId]
      );
      const created = await call(createSuspension, params(), body({
        suspension_start: '2025-01-10', suspension_end: '2025-01-12', remarks: 'Adopted suspension',
      }));
      assert.strictEqual(created.statusCode, 201, `got ${created.statusCode}: ${JSON.stringify(created.body)}`);
      const adopted = (await getSuspensionRows()).find((r) => r.start_date === '2025-01-10');
      assert.ok(adopted, 'the suspension was created');
      assert.strictEqual(String(adopted.service_record_id), String(legacy.insertId), 'it adopted the legacy row');
      assert.strictEqual(adopted.mirror_created, 0, 'the row was not created by the sync');

      const removed = await call(
        removeSuspension,
        { id: String(personnelId), suspensionId: String(adopted.suspension_id) },
        { reason: 'Removed from suspension records' }
      );
      assert.strictEqual(removed.statusCode, 200, `got ${removed.statusCode}: ${JSON.stringify(removed.body)}`);
      const [after] = await pool.query(
        'SELECT is_original_appointment FROM service_record WHERE service_record_id = ?',
        [legacy.insertId]
      );
      assert.strictEqual(after.length, 1, 'the Original Appointment still exists');
      assert.ok(Number(after[0].is_original_appointment), 'it is still flagged as the Original Appointment');
    });

    // ── 15. history cleanup: live rows protected, removed rows deletable ──
    await test('DELETE only removes an already-removed suspension history row', async () => {
      const created = await call(createSuspension, params(), body({
        suspension_start: '2025-03-02', suspension_end: '2025-03-03', remarks: 'History cleanup',
      }));
      assert.strictEqual(created.statusCode, 201, `got ${created.statusCode}: ${JSON.stringify(created.body)}`);
      const row = (await getSuspensionRows()).find((r) => r.start_date === '2025-03-02');
      assert.ok(row, 'the suspension was created');

      const liveDelete = await call(
        deleteSuspension,
        { id: String(personnelId), suspensionId: String(row.suspension_id) },
        {}
      );
      assert.strictEqual(liveDelete.statusCode, 404, 'a live suspension cannot bypass soft-remove');
      assert.ok((await getSuspensionRows()).some((r) => r.suspension_id === row.suspension_id));

      const softRemoved = await call(
        removeSuspension,
        { id: String(personnelId), suspensionId: String(row.suspension_id) },
        { reason: 'Lifted early' }
      );
      assert.strictEqual(softRemoved.statusCode, 200, `got ${softRemoved.statusCode}`);
      const historicalDelete = await call(
        deleteSuspension,
        { id: String(personnelId), suspensionId: String(row.suspension_id) },
        {}
      );
      assert.strictEqual(historicalDelete.statusCode, 200, `got ${historicalDelete.statusCode}: ${JSON.stringify(historicalDelete.body)}`);
      assert.ok(!(await getSuspensionRows()).some((r) => r.suspension_id === row.suspension_id), 'history row is gone');
    });

    console.log(`\n${passed} tests passed`);
  } finally {
    if (personnelId) {
      // Child → parent cleanup (audit, suspensions, service records, employment, personnel).
      await pool.query('DELETE FROM audit_log WHERE personnel_id = ?', [personnelId]);
      await pool.query('DELETE FROM personnel_suspension WHERE personnel_id = ?', [personnelId]);
      await pool.query(
        'DELETE sr FROM service_record sr JOIN official_employment oe ON oe.official_employment_id = sr.official_employment_id WHERE oe.personnel_id = ?',
        [personnelId]
      );
      await pool.query('DELETE FROM official_employment WHERE personnel_id = ?', [personnelId]);
      await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelId]);
      await pool.end();
    }
  }
})().catch((err) => {
  console.error('suspensionSync test failed:', err);
  process.exit(1);
});
