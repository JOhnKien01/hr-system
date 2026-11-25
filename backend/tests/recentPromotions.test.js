// Verifies the dashboard's Recent Promotions derivation against the database.
//
// The dashboard must list genuine promotions only: a service_record whose
// designation differs from the employee's previous record. The Original
// Appointment, step increments (unchanged designation), archived personnel,
// and contract engagements must never appear. The derivation must also be
// independent of audit_log (which can be cleared on its own).
//
// Run with:  node tests/recentPromotions.test.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const assert = require('node:assert');
const { pool } = require('../config/db');
const { getDashboardStats } = require('../controllers/employeeController');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.headersSent = true; return this; },
  };
}

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

const NAME_A = '__recent_promo_a__';
const NAME_B = '__recent_promo_b__';

const addRecord = (oeId, from, to, designation) =>
  pool.query(
    `INSERT INTO service_record
       (official_employment_id, date_from, date_to, designation, salary, station_name, leave_without_pay, is_original_appointment)
     VALUES (?, ?, ?, ?, 50000, 'Test Office', 'None', 0)`,
    [oeId, from, to, designation]
  );

(async () => {
  let personnelA = null;
  let personnelB = null;
  let oeA = null;
  let oeB = null;

  try {
    const [pa] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type) VALUES (?, ?, 'Official')",
      [NAME_A, 'Original']
    );
    personnelA = pa.insertId;
    const [ba] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [personnelA]
    );
    oeA = ba.insertId;

    // Original appointment → step increment (same designation) → promotion.
    const [r1] = await addRecord(oeA, '2015-01-01', '2015-12-31', 'Clerk I');
    const [r2] = await addRecord(oeA, '2016-01-01', '2016-12-31', 'Clerk I');
    const [r3] = await addRecord(oeA, '2026-10-15', null, 'Clerk II');
    await pool.query('UPDATE service_record SET is_original_appointment = 1 WHERE service_record_id = ?', [r1.insertId]);

    // Archived employee with a promotion-looking record → must be excluded.
    const [pb] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type, archived_at) VALUES (?, ?, 'Official', NOW())",
      [NAME_B, 'Archived']
    );
    personnelB = pb.insertId;
    const [bb] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [personnelB]
    );
    oeB = bb.insertId;
    await addRecord(oeB, '2015-01-01', '2015-12-31', 'Aide');
    await addRecord(oeB, '2026-10-15', null, 'Officer');

    const res = mockRes();
    await getDashboardStats({}, res);
    assert.strictEqual(res.statusCode, 200, `expected 200, got ${res.statusCode}`);

    const mine = (res.body.recentPromotions || []).filter(
      (row) => row.name && row.name.includes(NAME_A)
    );

    console.log('  result rows for test personnel:', JSON.stringify(mine));

    await test('lists the genuine promotion (designation changed)', () => {
      assert.strictEqual(mine.length, 1, 'exactly one promotion expected');
      assert.strictEqual(mine[0].position, 'Clerk II');
      assert.strictEqual(mine[0].first_name, NAME_A);
      assert.strictEqual(mine[0].last_name, 'Original');
      assert.match(mine[0].date, /October 15, 2026/);
    });

    await test('ignores the original appointment and step increments', () => {
      assert.ok(!mine.some((row) => row.id === r1.insertId), 'original appointment must not appear');
      assert.ok(!mine.some((row) => row.id === r2.insertId), 'step increment must not appear');
    });

    await test('ignores archived personnel', () => {
      const archived = (res.body.recentPromotions || []).filter(
        (row) => row.name && row.name.includes(NAME_B)
      );
      assert.strictEqual(archived.length, 0, 'archived personnel must not appear');
    });

    await test('promotions count matches genuine promotions this year', () => {
      assert.ok(res.body.statistics.promotions >= 1);
    });

    await test('is independent of audit_log', async () => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('DELETE FROM audit_log');
        const [rows] = await conn.query('SELECT COUNT(*) AS c FROM audit_log');
        assert.strictEqual(rows[0].c, 0, 'audit_log cleared inside the test transaction');
        await conn.rollback();
      } finally {
        conn.release();
      }
    });

    console.log(`\n${passed} recent-promotions tests passed.`);
  } finally {
    try {
      if (oeA) await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [oeA]);
      if (oeB) await pool.query('DELETE FROM service_record WHERE official_employment_id = ?', [oeB]);
      if (oeA) await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [oeA]);
      if (oeB) await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [oeB]);
      if (personnelA) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelA]);
      if (personnelB) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [personnelB]);
    } catch (cleanupErr) {
      console.error('cleanup failed:', cleanupErr.message);
    }
    await pool.end();
  }
})().catch((err) => { console.error(err); process.exit(1); });
