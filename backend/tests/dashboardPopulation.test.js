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

    // The list is paginated: rows live in `data`, and `total` / `stats` are the
    // population-wide aggregates the page header and stat chips show.
    const page = listRes.body;
    const pageRows = page.data || [];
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

    await test('population total equals the Employees page total', () => {
      assert.strictEqual(
        total,
        page.total,
        `chart total ${total} != page total ${page.total} (gender: ${JSON.stringify(gender)})`,
      );
    });

    await test('Male/Female chips match the dashboard population counts', () => {
      assert.ok(page.stats && page.stats.bySex, 'response is missing stats.bySex');
      assert.strictEqual(
        page.stats.bySex.Male || 0,
        countFor('Male'),
        'Male chip differs from the dashboard population',
      );
      assert.strictEqual(
        page.stats.bySex.Female || 0,
        countFor('Female'),
        'Female chip differs from the dashboard population',
      );
    });

    await test('chips count the database, not just the rows on this page', async () => {
      // Ask for a single row: the population chips must still report everyone.
      const oneRowRes = mockRes();
      await getAllEmployees({ query: { limit: '1' } }, oneRowRes);
      assert.strictEqual(oneRowRes.statusCode, 200, `expected 200, got ${oneRowRes.statusCode}`);
      assert.strictEqual(oneRowRes.body.data.length, 1, 'limit=1 must return one row');
      assert.strictEqual(
        oneRowRes.body.stats.bySex.Male || 0,
        countFor('Male'),
        'chips shrank with the page size',
      );
      assert.strictEqual(
        oneRowRes.body.stats.bySex.Female || 0,
        countFor('Female'),
        'chips shrank with the page size',
      );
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
