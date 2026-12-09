// Current-employment reconciliation after service-record mutations.
//
// The profile derives designation/status/salary from the current Service
// Record but reads position/office from official_employment.plantilla_id. A
// voided promotion used to leave that FK pointing at the voided item. These
// tests prove every supported SR mutation recalculates it in the same
// transaction, and that a failed reconciliation rolls the mutation back.
//
// DELETE /service-record/:srId is not implemented (the route returns 405) and
// there is no restore-voided endpoint, so those two scenarios are not
// applicable to this codebase.
//
// Run with:  node tests/serviceRecordReconciliation.test.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const assert = require('node:assert/strict');
const { pool } = require('../config/db');
const {
  appendServiceRecord,
  voidServiceRecord,
  updateServiceRecord,
  getEmployeeById,
  getDropdownOptions,
} = require('../controllers/employeeController');

// Pick vacant items at runtime: hardcoded ids drift as the real DB changes.
let PLANTILLA_A; // baseline item
let PLANTILLA_B; // first promotion item
let PLANTILLA_C; // second promotion item

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

const req = (id, body = {}) => ({
  params: { id: String(id), srId: String(body.srId || '') },
  body,
  user: { name: 'Tester', email: 'tester@example.gov' },
  headers: {},
});

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

(async () => {
  let personnelId = null;
  let oeId = null;
  let otherPersonnelId = null;
  let otherOeId = null;

  const getOE = async () =>
    (await pool.query('SELECT * FROM official_employment WHERE official_employment_id = ?', [oeId]))[0][0];
  const getRecord = async (srId) =>
    (await pool.query('SELECT * FROM service_record WHERE service_record_id = ?', [srId]))[0][0];
  const getOpen = async () =>
    (await pool.query(
      'SELECT * FROM service_record WHERE official_employment_id = ? AND voided_at IS NULL AND date_to IS NULL ORDER BY service_record_id',
      [oeId]
    ))[0];
  const clearSR = () => pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [oeId]);

  const addBaseline = (plantillaId, dateFrom, dateTo) =>
    pool.query(
      `INSERT INTO service_record
         (official_employment_id, date_from, date_to, designation, employment_status_id,
          salary, station_name, leave_without_pay, plantilla_id, is_original_appointment)
       VALUES (?, ?, ?, 'Clerk', 1, 50000, 'Old Office', 'None', ?, 1)`,
      [oeId, dateFrom, dateTo, plantillaId]
    );

  const promote = async (plantillaId, dateFrom, designation) => {
    const res = mockRes();
    await appendServiceRecord(
      req(personnelId, {
        dateFrom,
        designation,
        salary: 70000,
        officeEntityDivision: 'New Office',
        employmentStatusName: 'Permanent',
        plantillaId,
      }),
      res
    );
    return res;
  };

  const profile = async () => {
    const res = mockRes();
    await getEmployeeById(req(personnelId), res);
    return res.body;
  };

  try {
    const [vacant] = await pool.query(
      `SELECT pl.plantilla_id FROM plantilla_information pl
       WHERE NOT EXISTS (
         SELECT 1 FROM official_employment oe
         JOIN personnel p ON p.personnel_id = oe.personnel_id
         WHERE oe.plantilla_id = pl.plantilla_id
           AND p.deleted_at IS NULL AND p.archived_at IS NULL AND p.trashed_at IS NULL
       )
       ORDER BY pl.plantilla_id LIMIT 3`
    );
    assert.ok(vacant.length >= 3, 'need three vacant plantilla items for this test');
    [PLANTILLA_A, PLANTILLA_B, PLANTILLA_C] = vacant.map((row) => row.plantilla_id);

    const [p] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__recon_test__', '__recon_test__', 'Official')"
    );
    personnelId = p.insertId;
    const [oe] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, ?, 1)',
      [personnelId, PLANTILLA_A]
    );
    oeId = oe.insertId;

    console.log('serviceRecordReconciliation');

    // --- promotion create leaves the employee on the new item --------------
    let promotionId;
    await test('promotion creation points current employment at the new item', async () => {
      await clearSR();
      await addBaseline(PLANTILLA_A, '2015-01-02', null);
      const res = await promote(PLANTILLA_B, '2026-10-15', 'Administrative Aide VI');
      assert.equal(res.statusCode, 201, `expected 201, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      const oeRow = await getOE();
      assert.equal(oeRow.plantilla_id, PLANTILLA_B);
      const open = await getOpen();
      assert.equal(open.length, 1);
      assert.equal(open[0].plantilla_id, PLANTILLA_B);
      promotionId = open[0].service_record_id;
    });

    // --- void promotion restores the previous valid record -----------------
    await test('voiding a promotion restores the previous valid record and every derived field', async () => {
      const res = mockRes();
      await voidServiceRecord(
        req(personnelId, { srId: promotionId, reason: 'Promotion was entered in error' }),
        res
      );
      assert.equal(res.statusCode, 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      const oeRow = await getOE();
      assert.equal(oeRow.plantilla_id, PLANTILLA_A, 'employee returns to the baseline item');
      assert.ok((await getRecord(promotionId)).voided_at, 'voided row is kept but marked');

      const view = await profile();
      assert.equal(view.designation, 'Clerk');
      assert.equal(Number(view.salary), 50000);
      assert.equal(view.employment_status_name, 'Permanent');
      assert.equal(view.plantilla_id, PLANTILLA_A);
      const [[item]] = await pool.query(
        'SELECT pos.position_title FROM plantilla_information pl LEFT JOIN positions pos ON pos.position_id = pl.position_id WHERE pl.plantilla_id = ?',
        [PLANTILLA_A]
      );
      assert.equal(view.position_title, item?.position_title);
      assert.equal(view.operating_unit_name, (await pool.query(
        'SELECT ou.operating_unit_name FROM plantilla_information pl JOIN operating_unit ou ON ou.operating_unit_id = pl.operating_unit_id WHERE pl.plantilla_id = ?',
        [PLANTILLA_A]
      ))[0][0]?.operating_unit_name);
    });

    // --- legacy baseline with no recorded item -----------------------------
    await test('voiding a promotion off a legacy row restores the pre-promotion position', async () => {
      await clearSR();
      await pool.query(
        'UPDATE official_employment SET plantilla_id = ?, step = 1 WHERE official_employment_id = ?',
        [PLANTILLA_A, oeId]
      );
      await pool.query(
        `INSERT INTO service_record
           (official_employment_id, date_from, date_to, designation, employment_status_id,
            salary, station_name, leave_without_pay, plantilla_id, is_original_appointment)
         VALUES (?, '2015-01-02', NULL, 'Clerk', 1, 50000, 'Old Office', 'None', NULL, 1)`,
        [oeId]
      );

      let res = await promote(PLANTILLA_B, '2026-10-15', 'Administrative Aide VI');
      assert.equal(res.statusCode, 201, `promotion failed: ${JSON.stringify(res.body)}`);
      const promotion = (await getOpen()).find((r) => r.plantilla_id === PLANTILLA_B);
      assert.ok(promotion, 'the promotion row carries the new item');

      res = mockRes();
      await voidServiceRecord(
        req(personnelId, { srId: promotion.service_record_id, reason: 'Promotion was entered in error' }),
        res
      );
      assert.equal(res.statusCode, 200, `void failed: ${JSON.stringify(res.body)}`);
      assert.equal((await getOE()).plantilla_id, PLANTILLA_A, 'employee returns to the pre-promotion item');

      const view = await profile();
      assert.equal(view.plantilla_id, PLANTILLA_A);
      assert.equal(view.designation, 'Clerk');

      // Vacancy is read from official_employment, so the void must also free
      // the promoted item and put the restored one back in the occupied set.
      const dropdown = mockRes();
      await getDropdownOptions({}, dropdown);
      const vacantIds = dropdown.body.vacantPlantillaItems.map((item) => Number(item.plantilla_id));
      assert.ok(vacantIds.includes(PLANTILLA_B), 'voided promotion item is vacant again');
      assert.ok(!vacantIds.includes(PLANTILLA_A), 'restored item is no longer vacant');
    });

    // --- void promotion when a NEWER valid record exists -------------------
    await test('voiding an older promotion never overwrites a newer valid record', async () => {
      await clearSR();
      await pool.query(
        `UPDATE official_employment SET plantilla_id = ?, step = 1 WHERE official_employment_id = ?`,
        [PLANTILLA_A, oeId]
      );
      await addBaseline(PLANTILLA_A, '2015-01-02', '2026-10-14');
      let res = await promote(PLANTILLA_B, '2026-10-15', 'First Promotion');
      assert.equal(res.statusCode, 201, `first promotion failed: ${JSON.stringify(res.body)}`);
      const middle = (await getOpen()).find((r) => r.designation === 'First Promotion');

      res = await promote(PLANTILLA_C, '2026-11-15', 'Second Promotion');
      assert.equal(res.statusCode, 201, `second promotion failed: ${JSON.stringify(res.body)}`);
      assert.equal((await getOE()).plantilla_id, PLANTILLA_C);

      res = mockRes();
      await voidServiceRecord(req(personnelId, { srId: middle.service_record_id, reason: 'Duplicate entry removed' }), res);
      assert.equal(res.statusCode, 200, `void failed: ${JSON.stringify(res.body)}`);
      const oeRow = await getOE();
      assert.equal(oeRow.plantilla_id, PLANTILLA_C, 'newer valid record still wins');
    });

    // --- edit a promotion that stops being current -------------------------
    await test('editing a promotion recalculates the current item', async () => {
      await clearSR();
      await pool.query(
        'UPDATE official_employment SET plantilla_id = ?, step = 1 WHERE official_employment_id = ?',
        [PLANTILLA_A, oeId]
      );
      await addBaseline(PLANTILLA_A, '2015-01-02', null);
      let res = await promote(PLANTILLA_B, '2026-10-15', 'Administrative Aide VI');
      assert.equal(res.statusCode, 201, `promotion failed: ${JSON.stringify(res.body)}`);
      const current = (await getOpen()).find((r) => r.plantilla_id === PLANTILLA_B);

      res = mockRes();
      await updateServiceRecord(
        req(personnelId, {
          srId: current.service_record_id,
          date_from: '2027-06-01',
          date_to: null,
          designation: current.designation,
          employment_status_id: current.employment_status_id,
          salary: current.salary,
          station: current.station_name,
          reason: 'Corrected the effective date of this promotion',
        }),
        res
      );
      assert.equal(res.statusCode, 200, `edit failed: ${JSON.stringify(res.body)}`);
      assert.equal((await getOE()).plantilla_id, PLANTILLA_A, 'future-dated promotion is no longer current');
    });

    // --- Original Appointment is protected even when it is the only row ----
    await test('the Original Appointment cannot be voided, even as the only active record', async () => {
      await clearSR();
      await pool.query(
        'UPDATE official_employment SET plantilla_id = ?, step = 1 WHERE official_employment_id = ?',
        [PLANTILLA_A, oeId]
      );
      await addBaseline(PLANTILLA_A, '2015-01-02', null);
      const baseline = (await getOpen())[0];

      const res = mockRes();
      await voidServiceRecord(
        req(personnelId, { srId: baseline.service_record_id, reason: 'Remove the first appointment' }),
        res
      );
      assert.equal(res.statusCode, 400, `expected 400, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.match(res.body.error, /Original Appointment records are protected/);
      assert.equal((await getRecord(baseline.service_record_id)).voided_at, null, 'row is still active');
      assert.equal((await getOE()).plantilla_id, PLANTILLA_A, 'employment link is untouched');
    });

    // --- an append cannot move the protected flag through the API ----------
    await test('a direct append cannot move the Original Appointment flag off the protected row', async () => {
      const baseline = (await getOpen())[0];
      const res = mockRes();
      await appendServiceRecord(
        req(personnelId, {
          dateFrom: '2026-10-15',
          designation: 'Administrative Aide VI',
          salary: 70000,
          officeEntityDivision: 'New Office',
          employmentStatusName: 'Permanent',
          plantillaId: PLANTILLA_B,
          isOriginalAppointment: true,
        }),
        res
      );
      assert.equal(res.statusCode, 409, `expected 409, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.match(res.body.error, /Original Appointment records are protected/);
      assert.equal(Number((await getRecord(baseline.service_record_id)).is_original_appointment), 1);
      assert.equal((await getOpen()).length, 1, 'the rejected append was rolled back');
    });

    // --- authorized correction of the OA updates the profile + audit -------
    await test('a corrected Original Appointment updates the profile and keeps its audit trail', async () => {
      const baseline = (await getOpen())[0];
      const res = mockRes();
      await updateServiceRecord(
        req(personnelId, {
          srId: baseline.service_record_id,
          date_from: String(baseline.date_from).slice(0, 10),
          date_to: null,
          designation: 'Assistant Clerk',
          employment_status_id: baseline.employment_status_id,
          salary: 55000,
          station: 'Corrected Office',
          reason: 'Corrected the encoded designation and salary',
        }),
        res
      );
      assert.equal(res.statusCode, 200, `expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);

      const row = await getRecord(baseline.service_record_id);
      assert.equal(Number(row.is_original_appointment), 1, 'the OA flag survives the correction');
      assert.equal(row.designation, 'Assistant Clerk');
      assert.equal(Number(row.salary), 55000);
      assert.equal(row.station_name, 'Corrected Office');

      const view = await profile();
      assert.equal(view.designation, 'Assistant Clerk');
      assert.equal(Number(view.salary), 55000);
      assert.equal(view.plantilla_id, PLANTILLA_A);

      const audits = await pool.query(
        "SELECT * FROM service_record_audit WHERE service_record_id = ? AND action = 'corrected' AND reason = 'Corrected the encoded designation and salary'",
        [baseline.service_record_id]
      );
      assert.equal(audits[0].length, 1, 'the correction is audited');
      const oldValues = typeof audits[0][0].old_values === 'string'
        ? JSON.parse(audits[0][0].old_values)
        : audits[0][0].old_values;
      assert.equal(oldValues.designation, 'Clerk');
      assert.ok(audits[0][0].performed_by, 'actor recorded');
      assert.ok(audits[0][0].performed_at, 'time recorded');
    });

    // --- reconciliation failure rolls back the whole void ------------------
    await test('a plantilla conflict rolls back the void and its audit', async () => {
      await clearSR();
      await pool.query(
        'UPDATE official_employment SET plantilla_id = ?, step = 1 WHERE official_employment_id = ?',
        [PLANTILLA_A, oeId]
      );
      await addBaseline(PLANTILLA_A, '2015-01-02', null);
      let res = await promote(PLANTILLA_B, '2026-10-15', 'Administrative Aide VI');
      assert.equal(res.statusCode, 201, `promotion failed: ${JSON.stringify(res.body)}`);
      const current = (await getOpen()).find((r) => r.plantilla_id === PLANTILLA_B);

      // Put another active employee on the item the void would restore.
      const [other] = await pool.query(
        "INSERT INTO personnel (first_name, last_name, employment_type) VALUES ('__recon_other__', '__recon_other__', 'Official')"
      );
      otherPersonnelId = other.insertId;
      const [otherOe] = await pool.query(
        'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, ?, 1)',
        [otherPersonnelId, PLANTILLA_A]
      );
      otherOeId = otherOe.insertId;

      res = mockRes();
      await voidServiceRecord(
        req(personnelId, { srId: current.service_record_id, reason: 'Attempt conflicts with a filled item' }),
        res
      );
      assert.equal(res.statusCode, 409, `expected 409, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.ok(res.body.error.match(/occupied/i));
      assert.equal((await getRecord(current.service_record_id)).voided_at, null, 'void was rolled back');
      assert.equal((await getOE()).plantilla_id, PLANTILLA_B, 'promotion item was not rolled back');
      const audits = await pool.query(
        "SELECT * FROM service_record_audit WHERE service_record_id = ? AND action = 'voided' AND reason = 'Attempt conflicts with a filled item'",
        [current.service_record_id]
      );
      assert.equal(audits[0].length, 0, 'audit row was rolled back too');
    });

    console.log(`\n${passed} serviceRecordReconciliation tests passed.`);
  } finally {
    try {
      await clearSR();
      if (oeId) await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [oeId]);
      if (personnelId) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelId]);
      if (otherOeId) await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [otherOeId]);
      if (otherPersonnelId) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [otherPersonnelId]);
    } catch (cleanupErr) {
      console.error('cleanup failed:', cleanupErr.message);
    }
    await pool.end();
  }
})().catch((err) => { console.error(err); process.exit(1); });
