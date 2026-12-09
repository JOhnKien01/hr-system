// End-to-end test for appendServiceRecord (the Promote / Step Increment
// endpoint) against the database. Confirms that a personnel with a single
// (even closed) service record can be promoted, while one with no service
// records at all is rejected — and that an open record is still closed out
// correctly when a new entry is appended.
//
// Run with:  node tests/appendServiceRecord.test.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const assert = require('node:assert');
const { pool } = require('../config/db');
const { appendServiceRecord } = require('../controllers/employeeController');

function mockRes() {
  return {
    statusCode: null,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.headersSent = true; return this; },
  };
}

async function callPromote(personnelId, body) {
  const res = mockRes();
  await appendServiceRecord({ params: { id: String(personnelId) }, body, headers: {} }, res);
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
  let officialEmploymentId = null;

  const addRecord = (dateFrom, dateTo) =>
    pool.query(
      `INSERT INTO service_record
         (official_employment_id, date_from, date_to, designation, salary, station_name, leave_without_pay)
       VALUES (?, ?, ?, 'Original Designation', 50000, 'Original Office', 'None')`,
      [officialEmploymentId, dateFrom, dateTo]
    );

  const getRecords = async () =>
    (await pool.query(
      'SELECT * FROM service_record WHERE official_employment_id = ? ORDER BY service_record_id',
      [officialEmploymentId]
    ))[0];

  const promoteBody = (overrides = {}) => ({
    dateFrom: '2026-10-15',
    designation: 'Promoted Designation',
    salary: 70000,
    officeEntityDivision: 'Promoted Office',
    ...overrides,
  });

  try {
    const [p] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__promo_test__', '__promo_test__', 'Official')"
    );
    personnelId = p.insertId;
    const [oe] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [personnelId]
    );
    officialEmploymentId = oe.insertId;

    console.log('appendServiceRecord');

    // --- zero records: ineligible -----------------------------------------
    await test('rejects a personnel with NO service records', async () => {
      const res = await callPromote(personnelId, promoteBody());
      assert.strictEqual(res.statusCode, 400, `expected 400, got ${res.statusCode}`);
      assert.match(res.body.error, /no service record/i);
      assert.strictEqual((await getRecords()).length, 0, 'no record should have been inserted');
    });

    // --- one CLOSED record: eligible (the reported bug) -------------------
    await test('promotes a personnel whose only record is CLOSED', async () => {
      const [cls] = await addRecord('2017-10-14', '2026-10-14');
      const res = await callPromote(personnelId, promoteBody());
      assert.strictEqual(res.statusCode, 201, `expected 201, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      const rows = await getRecords();
      assert.strictEqual(rows.length, 2, 'a new open record should exist');
      const closed = rows.find((r) => r.service_record_id === cls.insertId);
      assert.strictEqual(String(closed.date_to).slice(0, 10), '2026-10-14', 'closed record is left untouched');
      const rows2 = await pool.query(
        'SELECT * FROM service_record WHERE official_employment_id = ? AND date_to IS NULL',
        [officialEmploymentId]
      );
      assert.strictEqual(rows2[0].length, 1, 'exactly one open record exists');
      assert.strictEqual(rows2[0][0].designation, 'Promoted Designation', 'new record carries the new designation');
      await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
    });

    // --- closed baseline: a date inside its range is rejected (no overlap) -
    await test('rejects a promotion that overlaps a closed record', async () => {
      await addRecord('2017-10-14', '2026-10-14');
      const res = await callPromote(personnelId, promoteBody({ dateFrom: '2020-01-01' }));
      assert.strictEqual(res.statusCode, 400, `expected 400, got ${res.statusCode}`);
      assert.match(res.body.error, /after the last service record ended/i);
      assert.strictEqual((await getRecords()).length, 1, 'no record should have been inserted');
      await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
    });

    // --- one OPEN record: eligible, and the old open row is closed --------
    await test('promotes a personnel whose only record is OPEN, closing it', async () => {
      const [open] = await addRecord('2015-01-02', null);
      const res = await callPromote(personnelId, promoteBody());
      assert.strictEqual(res.statusCode, 201, `expected 201, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      const rows = await getRecords();
      const closed = rows.find((r) => r.service_record_id === open.insertId);
      assert.strictEqual(String(closed.date_to).slice(0, 10), '2026-10-14', 'old open record closes the day before');
      assert.strictEqual(rows.filter((r) => r.date_to == null).length, 1, 'exactly one open record remains');
      await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
    });

    // --- multiple records: closes the newest open one ---------------------
    await test('promotes with multiple records, closing the open one', async () => {
      await addRecord('2010-01-01', '2015-01-01');
      await addRecord('2015-01-02', null);
      const res = await callPromote(personnelId, promoteBody({ designation: 'Newest Designation' }));
      assert.strictEqual(res.statusCode, 201, `expected 201, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      const rows = await getRecords();
      const open = rows.filter((r) => r.date_to == null);
      assert.strictEqual(open.length, 1, 'exactly one open record');
      assert.strictEqual(open[0].designation, 'Newest Designation');
      await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
    });

    // --- guard rejections for the promotion workflow ----------------------
    let otherPersonnelId = null;
    let otherEmploymentId = null;
    try {
      const [other] = await pool.query(
        "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__promo_other__', '__promo_other__', 'Official')"
      );
      otherPersonnelId = other.insertId;
      // The test employee above already holds plantilla item 1, so a second
      // official_employment on the same item models an occupied plantilla.
      const [otherOe] = await pool.query(
        'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
        [otherPersonnelId]
      );
      otherEmploymentId = otherOe.insertId;

      await test('rejects promoting onto an OCCUPIED plantilla item', async () => {
        await addRecord('2015-01-02', null);
        const res = await callPromote(personnelId, promoteBody({ plantillaId: 1 }));
        assert.strictEqual(res.statusCode, 409, `expected 409, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
        assert.match(res.body.error, /occupied/i);
        assert.strictEqual((await getRecords()).length, 1, 'no record should have been inserted');
        await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
      });

      await test('rejects promoting to a NONEXISTENT plantilla item', async () => {
        await addRecord('2015-01-02', null);
        const res = await callPromote(personnelId, promoteBody({ plantillaId: 999999999 }));
        assert.strictEqual(res.statusCode, 400, `expected 400, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
        assert.match(res.body.error, /not found/i);
        await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
      });
    } finally {
      if (otherEmploymentId) {
        await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [otherEmploymentId]);
        await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [otherEmploymentId]);
      }
      if (otherPersonnelId) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [otherPersonnelId]);
    }

    await test('rejects a ZERO salary', async () => {
      await addRecord('2015-01-02', null);
      const res = await callPromote(personnelId, promoteBody({ salary: 0 }));
      assert.strictEqual(res.statusCode, 400, `expected 400, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.match(res.body.error, /greater than 0/i);
      await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
    });

    await test('rejects an UNKNOWN employment status name', async () => {
      await addRecord('2015-01-02', null);
      const res = await callPromote(personnelId, promoteBody({ employmentStatusName: 'Not A Real Status' }));
      assert.strictEqual(res.statusCode, 400, `expected 400, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.match(res.body.error, /employment status/i);
      await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
    });

    console.log(`\n${passed} appendServiceRecord tests passed.`);
  } finally {
    try {
      if (officialEmploymentId) {
        await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [officialEmploymentId]);
        await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [officialEmploymentId]);
      }
      if (personnelId) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelId]);
    } catch (cleanupErr) {
      console.error('cleanup failed:', cleanupErr.message);
    }
    await pool.end();
  }
})().catch((err) => { console.error(err); process.exit(1); });
