// Persisted suspension status + automatic completion (DB-backed).
//
// Covers the rule the Suspension tab and the Service Record both read:
//   - a new suspension starts ACTIVE
//   - the hourly sweep marks a suspension SERVED only after its end date has
//     fully elapsed (the end date is inclusive — ending today stays Active)
//   - the sweep is idempotent: a second run changes nothing
//   - completion keeps the SAME linked service-record mirror (no duplicate)
//   - a manual early lifting stores LIFTED with the actual removal date and is
//     never overwritten by a later sweep
//   - GET /suspensions exposes status + removed_on to both tabs
//
// Requires `node migrations/migrate_suspension_status.js` to have run against
// the target schema (hris_test for this file).
//
// Run with:  ENV_FILE=.env.test node tests/suspensionCompletion.test.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const assert = require('node:assert');
const { pool } = require('../config/db');
const {
  completeDueSuspensions,
  processSuspensionEndNotifications,
} = require('../utils/suspensionEndNotificationJob');
const {
  createSuspension,
  removeSuspension,
  getSuspensions,
  getServiceRecordHistory,
} = require('../controllers/employeeController');

function mockRes() {
  return {
    statusCode: null,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.statusCode = this.statusCode ?? 200; this.body = payload; this.headersSent = true; return this; },
  };
}

function call(controller, params, body = {}) {
  const res = mockRes();
  return controller({ params, body, headers: {} }, res).then(() => res);
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

const iso = (value) => (value === null || value === undefined ? null : String(value).slice(0, 10));

(async () => {
  let personnelId = null;
  let officialEmploymentId = null;
  const createdIds = [];

  const params = () => ({ id: String(personnelId) });

  const suspensionRow = async (suspensionId) =>
    (await pool.query(
      `SELECT suspension_id,
              DATE_FORMAT(suspension_start, '%Y-%m-%d') AS start_date,
              DATE_FORMAT(suspension_end, '%Y-%m-%d') AS end_date,
              DATE_FORMAT(removed_on, '%Y-%m-%d') AS removed_on,
              status, removed_at, service_record_id, mirror_created
       FROM personnel_suspension WHERE suspension_id = ?`,
      [suspensionId]
    ))[0][0];

  const mirrorCount = async (suspensionId) =>
    (await pool.query(
      `SELECT COUNT(*) AS total FROM personnel_suspension ps
       JOIN service_record sr ON sr.service_record_id = ps.service_record_id
       WHERE ps.suspension_id = ?`,
      [suspensionId]
    ))[0][0].total;

  const addSuspension = async (start, end) => {
    const res = await call(createSuspension, params(), {
      suspension_start: start,
      suspension_end: end,
      remarks: 'Completion test',
    });
    assert.strictEqual(res.statusCode, 201, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
    createdIds.push(res.body.suspension.suspension_id);
    return res.body.suspension;
  };

  try {
    const [[today]] = await pool.query(`
      SELECT DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 10 DAY), '%Y-%m-%d') AS ten_days_ago,
             DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 DAY), '%Y-%m-%d')  AS yesterday,
             DATE_FORMAT(CURDATE(), '%Y-%m-%d')                            AS today,
             DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 1 DAY), '%Y-%m-%d')  AS tomorrow,
             DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 10 DAY), '%Y-%m-%d') AS in_ten_days
    `);

    const [p] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__susp_complete__', '__susp_complete__', 'Official')"
    );
    personnelId = p.insertId;
    const [oe] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [personnelId]
    );
    officialEmploymentId = oe.insertId;
    await pool.query(
      `INSERT INTO service_record
         (official_employment_id, date_from, date_to, designation, salary, station_name, leave_without_pay)
       VALUES (?, '2020-01-01', NULL, 'Clerk', 30000, 'Main Office', 'None')`,
      [officialEmploymentId]
    );

    console.log('suspensionCompletion');

    // ── 1. new suspensions start ACTIVE ───────────────────────────────────
    let elapsedId = null;
    let endsTodayId = null;
    let futureId = null;
    await test('a new suspension starts ACTIVE with no removal recorded', async () => {
      elapsedId = (await addSuspension(today.ten_days_ago, today.yesterday)).suspension_id;
      endsTodayId = (await addSuspension(today.yesterday, today.today)).suspension_id;
      futureId = (await addSuspension(today.today, today.in_ten_days)).suspension_id;

      for (const id of [elapsedId, endsTodayId, futureId]) {
        const row = await suspensionRow(id);
        assert.strictEqual(row.status, 'ACTIVE', `suspension ${id} starts Active`);
        assert.strictEqual(row.removed_at, null, 'not removed');
        assert.strictEqual(row.removed_on, null, 'no closing date yet');
      }
    });

    // ── 2. sweep completes only the fully elapsed term ────────────────────
    await test('the sweep marks only the fully elapsed suspension SERVED', async () => {
      const result = await completeDueSuspensions({ db: pool });
      assert.strictEqual(result.completed.length, 1, `completed ${result.completed.length}`);

      const elapsed = await suspensionRow(elapsedId);
      assert.strictEqual(elapsed.status, 'SERVED');
      assert.strictEqual(elapsed.removed_on, today.yesterday, 'closed on its real end date');
      assert.ok(elapsed.removed_at, 'removal timestamp recorded');

      // End date is inclusive: a term ending today is still Active.
      assert.strictEqual((await suspensionRow(endsTodayId)).status, 'ACTIVE');
      assert.strictEqual((await suspensionRow(futureId)).status, 'ACTIVE');
    });

    // ── 3. completion never duplicates the service-record entry ───────────
    await test('completion keeps the same single linked service-record entry', async () => {
      const row = await suspensionRow(elapsedId);
      assert.ok(row.service_record_id, 'mirror link preserved');
      assert.strictEqual(await mirrorCount(elapsedId), 1, 'exactly one mirror');

      const history = await call(getServiceRecordHistory, params());
      // After completion the suspension is SERVED, so it no longer "owns"
      // its mirror row (the row becomes a freely editable historical entry);
      // the mirror row itself is still present exactly once.
      assert.ok(
        history.body.some((r) => r.service_record_id === row.service_record_id),
        'the suspension mirror row is still present in history',
      );
    });

    // ── 4. idempotency ────────────────────────────────────────────────────
    await test('running the sweep again changes nothing', async () => {
      const before = await suspensionRow(elapsedId);
      const again = await completeDueSuspensions({ db: pool });
      assert.strictEqual(again.completed.length, 0, 'nothing completed twice');
      const after = await suspensionRow(elapsedId);
      assert.deepStrictEqual(after, before, 'row untouched by the repeat run');
    });

    // ── 5. the notification pass also persists completion ────────────────
    await test('the notification sweep persists completion before its notification dedup', async () => {
      const [extra] = await pool.query(
        "INSERT INTO personnel_suspension (personnel_id, suspension_start, suspension_end, remarks, status) VALUES (?, ?, ?, 'Sweep test', 'ACTIVE')",
        [personnelId, today.ten_days_ago, today.yesterday]
      );
      createdIds.push(extra.insertId);

      const summary = await processSuspensionEndNotifications({ db: pool });
      assert.ok(summary.completed >= 1, `completed ${summary.completed}`);
      assert.strictEqual((await suspensionRow(extra.insertId)).status, 'SERVED');
    });

    // ── 6. manual early lifting keeps its own date and is never reopened ──
    let liftedId = null;
    await test('an early lifting stores LIFTED with the actual removal date', async () => {
      liftedId = (await addSuspension(today.today, today.in_ten_days)).suspension_id;
      const res = await call(
        removeSuspension,
        { id: String(personnelId), suspensionId: String(liftedId) },
        { reason: 'Lifted by the appointing authority', action: 'LIFTED', removalDate: today.today }
      );
      assert.strictEqual(res.statusCode, 200, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);

      const row = await suspensionRow(liftedId);
      assert.strictEqual(row.status, 'LIFTED');
      assert.strictEqual(row.removed_on, today.today, 'the entered lift date is preserved');
      assert.strictEqual(row.start_date, today.today, 'original start date preserved');
      assert.strictEqual(row.end_date, today.in_ten_days, 'original end date preserved');

      const sweep = await completeDueSuspensions({ db: pool });
      assert.strictEqual(sweep.completed.length, 0, 'a lifted row is never completed');
      assert.strictEqual((await suspensionRow(liftedId)).status, 'LIFTED');
    });

    // ── 7. both tabs read the same stored values ──────────────────────────
    await test('GET /suspensions exposes the persisted status and closing date', async () => {
      const res = await call(getSuspensions, params());
      assert.strictEqual(res.statusCode, 200);

      const served = res.body.find((r) => r.suspension_id === elapsedId);
      assert.strictEqual(served.status, 'SERVED');
      assert.strictEqual(iso(served.removed_on), today.yesterday);

      const lifted = res.body.find((r) => r.suspension_id === liftedId);
      assert.strictEqual(lifted.status, 'LIFTED');
      assert.strictEqual(iso(lifted.removed_on), today.today);

      const active = res.body.find((r) => r.suspension_id === endsTodayId);
      assert.strictEqual(active.status, 'ACTIVE');
      assert.strictEqual(active.removed_on, null);
    });

    console.log(`\n${passed} suspension completion tests passed`);
  } finally {
    if (personnelId) {
      await pool.query('DELETE FROM audit_log WHERE personnel_id = ?', [personnelId]);
      await pool.query('DELETE FROM personnel_suspension WHERE personnel_id = ?', [personnelId]);
      await pool.query(
        'DELETE FROM service_record WHERE official_employment_id = ?',
        [officialEmploymentId]
      );
      await pool.query('DELETE FROM official_employment WHERE personnel_id = ?', [personnelId]);
      await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelId]);
    }
    await pool.end();
  }
})().catch((err) => {
  console.error('suspensionCompletion test failed:', err);
  process.exit(1);
});
