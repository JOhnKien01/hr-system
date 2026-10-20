// Verifies the dashboard "Employee Population" chart against the Employees page.
//
// The chart and the Employees page must count the SAME people: personnel that
// hold an official_employment row (relationship-driven, like
// employeeController.getAllEmployees). Contract personnel have their own
// page and their own COS/JO card, so they must never inflate the Employee
// Population.
//
// DB env comes from config/db (ENV_FILE or .env.local).
// Run with:  node tests/dashboardPopulation.test.js
const assert = require('node:assert');
const { pool } = require('../config/db');
const { getDashboardStats, getAllEmployees } = require('../controllers/employeeController');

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

const MARK = '__pop_test__';

(async () => {
  let officialPersonnel = null;
  let contractPersonnel = null;
  let oeId = null;

  try {
    const [oi] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type, sex) VALUES (?, 'Official', 'Official', 'Female')",
      [MARK]
    );
    officialPersonnel = oi.insertId;
    const [oe] = await pool.query(
      'INSERT INTO official_employment (personnel_id, plantilla_id, step) VALUES (?, 1, 1)',
      [officialPersonnel]
    );
    oeId = oe.insertId;

    const [ci] = await pool.query(
      "INSERT INTO personnel (first_name, last_name, employment_type, sex) VALUES (?, 'Contract', 'Contract', 'Male')",
      [MARK]
    );
    contractPersonnel = ci.insertId;

    const statsRes = mockRes();
    await getDashboardStats({}, statsRes);
    assert.strictEqual(statsRes.statusCode, 200, `expected 200, got ${statsRes.statusCode}`);

    const listRes = mockRes();
    await getAllEmployees({}, listRes);
    assert.strictEqual(listRes.statusCode, 200, `expected 200, got ${listRes.statusCode}`);

    const pageRows = listRes.body;
    const gender = statsRes.body.gender || [];
    const countFor = (label) => gender.find((row) => row.label === label)?.count || 0;
    const total = gender.reduce((sum, row) => sum + row.count, 0);

    await test('contract personnel never appear on the Employees page', () => {
      assert.strictEqual(
        pageRows.some((row) => row.employee_id === contractPersonnel),
        false,
        'contract row leaked into the official list',
      );
    });

    await test('population total equals the Employees page list length', () => {
      assert.strictEqual(
        total,
        pageRows.length,
        `chart total ${total} != page length ${pageRows.length} (gender: ${JSON.stringify(gender)})`,
      );
    });

    await test('Male/Female counts match the Employees page chips', () => {
      const bySex = pageRows.reduce(
        (acc, row) => {
          if (row.sex === 'Male') acc.Male += 1;
          else if (row.sex === 'Female') acc.Female += 1;
          return acc;
        },
        { Male: 0, Female: 0 },
      );
      assert.strictEqual(countFor('Male'), bySex.Male, 'Male count differs from the page');
      assert.strictEqual(countFor('Female'), bySex.Female, 'Female count differs from the page');
    });

    await test('the seeded official employee is counted', () => {
      assert.ok(countFor('Female') >= 1, 'seeded official Female must be counted');
    });

    console.log(`\n${passed} dashboard population tests passed.`);
  } finally {
    try {
      if (oeId) await pool.query('DELETE FROM official_employment WHERE official_employment_id = ?', [oeId]);
      if (officialPersonnel) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [officialPersonnel]);
      if (contractPersonnel) await pool.query('DELETE FROM personnel WHERE personnel_id = ?', [contractPersonnel]);
    } catch (cleanupErr) {
      console.error('cleanup failed:', cleanupErr.message);
    }
    await pool.end();
  }
})().catch((err) => { console.error(err); process.exit(1); });
