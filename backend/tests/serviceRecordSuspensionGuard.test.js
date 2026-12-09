// Employee-initiated Service Record writes use the active suspension guard;
// suspension-owned mirrors remain available.
//
// Run with:  ENV_FILE=.env.test node tests/serviceRecordSuspensionGuard.test.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const assert = require('node:assert');
const { pool } = require('../config/db');
const {
  appendServiceRecord,
  addPreviousServiceRecord,
  createSuspension,
} = require('../controllers/employeeController');

function mockRes() {
  return {
    statusCode: null,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.headersSent = true; return this; },
  };
}

async function call(controller, personnelId, body = {}) {
  const res = mockRes();
  await controller({ params: { id: String(personnelId) }, body, headers: {}, user: null }, res);
  return res;
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

(async () => {
  let personnelId = null;
  let employmentId = null;
  let baselineId = null;
  let statusId = null;

  const previousBody = (overrides = {}) => ({
    records: [{
      dateFrom: '2020-01-01',
      dateTo: '2020-12-31',
      designation: 'Historical Clerk',
      station: 'Main Office',
    }],
    ...overrides,
  });

  const countRecords = async () =>
    (await pool.query('SELECT COUNT(*) AS total FROM service_record WHERE official_employment_id = ?', [employmentId]))[0][0].total;

  const removeExtraRecords = async () => {
    await pool.query(
      'DELETE FROM service_record WHERE official_employment_id = ? AND service_record_id <> ?',
      [employmentId, baselineId]
    );
    await pool.query(
      'UPDATE service_record SET date_to = NULL, separation_cause = NULL WHERE service_record_id = ?',
      [baselineId]
    );
  };

  const addSuspension = (start, end) =>
    pool.query(
      'INSERT INTO personnel_suspension (personnel_id, suspension_start, suspension_end, remarks) VALUES (?, ?, ?, ?)',
      [personnelId, start, end, 'Guard test']
    );

  try {
    const [[today]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS iso, DATE_SUB(CURDATE(), INTERVAL 1 DAY) AS yesterday, DATE_ADD(CURDATE(), INTERVAL 1 DAY) AS tomorrow");
    const [p] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__susp_guard__', '__susp_guard__', 'Official')"
    );
    personnelId = p.insertId;
    const [oe] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [personnelId]
    );
    employmentId = oe.insertId;
    const [baseline] = await pool.query(
      `INSERT INTO service_record
         (official_employment_id, date_from, designation, salary, station_name, leave_without_pay)
       VALUES (?, DATE_SUB(CURDATE(), INTERVAL 2 YEAR), 'Clerk', 30000, 'Main Office', 'None')`,
      [employmentId]
    );
    baselineId = baseline.insertId;
    const [status] = await pool.query(
      "INSERT INTO employment_statuses (status_initial, status_name) VALUES ('SU', 'Suspended')"
    );
    statusId = status.insertId;

    console.log('serviceRecordSuspensionGuard');

    await test('allows a Service Record when there is no suspension', async () => {
      const before = await countRecords();
      const res = await call(addPreviousServiceRecord, personnelId, previousBody());
      assert.strictEqual(res.statusCode, 201, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await countRecords(), before + 1);
      await removeExtraRecords();
    });

    let activeSuspensionId = null;
    await test('blocks promotion and historical entries while a dated suspension covers today', async () => {
      const [row] = await addSuspension(today.yesterday, today.tomorrow);
      activeSuspensionId = row.insertId;
      const before = await countRecords();

      const previous = await call(addPreviousServiceRecord, personnelId, {
        records: [{ dateFrom: today.yesterday, dateTo: today.tomorrow, designation: 'Historical Clerk', station: 'Main Office' }],
      });
      assert.strictEqual(previous.statusCode, 409, `got ${previous.statusCode}: ${JSON.stringify(previous.body)}`);
      assert.match(previous.body.error, /under suspension/i);
      assert.strictEqual(await countRecords(), before, 'no historical Service Record was written');

      const promote = await call(appendServiceRecord, personnelId, {
        dateFrom: today.iso,
        designation: 'Promoted Clerk',
        salary: 40000,
      });
      assert.strictEqual(promote.statusCode, 409, `got ${promote.statusCode}: ${JSON.stringify(promote.body)}`);
      assert.match(promote.body.error, /under suspension/i);
      assert.strictEqual(await countRecords(), before, 'no Service Record was written');
    });

    await test('allows entries again once the suspension is removed', async () => {
      await pool.query('UPDATE personnel_suspension SET removed_at = NOW() WHERE suspension_id = ?', [activeSuspensionId]);
      const before = await countRecords();
      const res = await call(addPreviousServiceRecord, personnelId, previousBody());
      assert.strictEqual(res.statusCode, 201, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await countRecords(), before + 1);
      await removeExtraRecords();
    });

    await test('allows entries when status text says suspended but no suspension record is active', async () => {
      await pool.query('UPDATE service_record SET employment_status_id = ? WHERE service_record_id = ?', [statusId, baselineId]);
      const before = await countRecords();
      const res = await call(addPreviousServiceRecord, personnelId, previousBody());
      assert.strictEqual(res.statusCode, 201, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await countRecords(), before + 1);
      await removeExtraRecords();
      await pool.query('UPDATE service_record SET employment_status_id = NULL WHERE service_record_id = ?', [baselineId]);
    });

    await test('allows entries after a suspension has ended', async () => {
      await addSuspension('2020-01-01', '2020-02-01');
      const before = await countRecords();
      const res = await call(addPreviousServiceRecord, personnelId, previousBody());
      assert.strictEqual(res.statusCode, 201, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await countRecords(), before + 1);
      await removeExtraRecords();
    });

    await test('the Suspension module still mirrors an active suspension', async () => {
      const before = await countRecords();
      const res = await call(createSuspension, personnelId, {
        suspension_start: today.yesterday,
        suspension_end: today.tomorrow,
        remarks: 'Mirror still works',
      });
      assert.strictEqual(res.statusCode, 201, `got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.strictEqual(await countRecords(), before + 1, 'one mirrored Service Record was written');
    });

    console.log(`\n${passed} serviceRecordSuspensionGuard tests passed.`);
  } finally {
    if (personnelId) {
      await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [employmentId]);
      await pool.query('DELETE FROM service_record_separation WHERE official_employment_id = ?', [employmentId]);
      await pool.query('DELETE FROM personnel_suspension WHERE personnel_id = ?', [personnelId]);
      await pool.query('DELETE FROM audit_log WHERE personnel_id = ?', [personnelId]);
      await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [employmentId]);
      await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelId]);
    }
    if (statusId) await pool.query('DELETE FROM employment_statuses WHERE employment_status_id = ?', [statusId]);
    await pool.end();
  }
})().catch((err) => { console.error(err); process.exit(1); });
