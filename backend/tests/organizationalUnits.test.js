// Verifies GET /employees/organizational-units returns the database's real
// organizational units and plantilla items (not mocked data): every unit in
// organizational_units appears, its item count matches plantilla_information,
// and occupancy matches the active-official-employee rule the rest of the
// app uses.
//
// DB env comes from config/db (ENV_FILE or .env.local).
// Run with:  node tests/organizationalUnits.test.js
const assert = require('node:assert');
const { pool } = require('../config/db');
const {
  getOrganizationalUnitsOverview,
} = require('../controllers/organizationalUnitController');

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

// Active occupancy: a plantilla item is held by a personnel row that is not
// deleted, archived or trashed — the same rule the endpoint applies.
const ACTIVE_OCCUPANCY_SQL = `
  SELECT COUNT(*) AS c
  FROM plantilla_information pl
  WHERE EXISTS (
    SELECT 1
    FROM official_employment oe
    JOIN personnel p ON p.personnel_id = oe.personnel_id
    WHERE oe.plantilla_id = pl.plantilla_id
      AND p.deleted_at IS NULL
      AND p.archived_at IS NULL
      AND p.trashed_at IS NULL
  )`;

(async () => {
  try {
    const [unitRows] = await pool.query(
      'SELECT id, unit_code, unit_name FROM organizational_units ORDER BY unit_code'
    );

    const res = mockRes();
    await getOrganizationalUnitsOverview({}, res);

    assert.strictEqual(res.statusCode, 200, `expected 200, got ${res.statusCode}`);

    const units = res.body?.units;

    await test('every organizational unit is returned from the database', () => {
      assert.ok(Array.isArray(units), 'response.units must be an array');
      assert.deepStrictEqual(
        units.map((unit) => [unit.code, unit.name]),
        unitRows.map((row) => [row.unit_code, row.unit_name])
      );
    });

    await test('each unit carries the plantilla items assigned to it', async () => {
      for (const row of unitRows) {
        const [[{ c }]] = await pool.query(
          'SELECT COUNT(*) AS c FROM plantilla_information WHERE organizational_unit_id = ?',
          [row.id]
        );
        const unit = units.find((entry) => entry.code === row.unit_code);
        assert.ok(unit, `unit ${row.unit_code} missing from the response`);
        assert.strictEqual(
          unit.plantillaItems.length,
          Number(c),
          `unit ${row.unit_code}: items ${unit.plantillaItems.length} != plants ${c}`
        );
        assert.strictEqual(
          unit.totalPlantillaItems,
          Number(c),
          `unit ${row.unit_code}: totalPlantillaItems drifted from the DB`
        );
      }
    });

    await test('items expose the API shape the dashboard renders', () => {
      const items = units.flatMap((unit) => unit.plantillaItems);
      assert.ok(items.length > 0, 'no plantilla items returned');
      for (const item of items) {
        assert.ok(item.id, 'missing plantilla id');
        assert.match(item.itemNumber, /^OSEC-DOTrB-.+-\d{4}$/);
        assert.ok(item.positionTitle, 'missing position title');
        assert.ok(['K', 'T', 'S', 'A'].includes(item.levelCode), `unexpected level ${item.levelCode}`);
        assert.ok(item.levelName, 'missing level name');
        assert.ok(['Occupied', 'Vacant'].includes(item.status), `unexpected status ${item.status}`);
      }
    });

    await test('each item carries the name of the person holding it', async () => {
      for (const unit of units) {
        for (const item of unit.plantillaItems) {
          const [[expected]] = await pool.query(
            `SELECT CONCAT_WS(' ', p.first_name, NULLIF(p.middle_name, ''), p.last_name, NULLIF(p.suffix_name, '')) AS name
             FROM official_employment oe
             JOIN personnel p ON p.personnel_id = oe.personnel_id
             WHERE oe.plantilla_id = ?
               AND p.deleted_at IS NULL
               AND p.archived_at IS NULL
               AND p.trashed_at IS NULL
             ORDER BY oe.official_employment_id
             LIMIT 1`,
            [item.id]
          );

          if (item.status === 'Occupied') {
            assert.ok(expected?.name, `occupied item ${item.itemNumber} has no holder in the DB`);
            assert.strictEqual(
              item.personnelName,
              expected.name,
              `item ${item.itemNumber}: name drifted from the personnel row`
            );
          } else {
            assert.strictEqual(
              item.personnelName,
              null,
              `vacant item ${item.itemNumber} returned a personnel name`
            );
          }
        }
      }
    });

    await test('occupancy matches active official employment in the database', async () => {
      const [[{ c: expectedOccupied }]] = await pool.query(ACTIVE_OCCUPANCY_SQL);
      const reportedOccupied = units
        .flatMap((unit) => unit.plantillaItems)
        .filter((item) => item.status === 'Occupied').length;

      assert.strictEqual(
        reportedOccupied,
        Number(expectedOccupied),
        `reported ${reportedOccupied} occupied, DB says ${expectedOccupied}`
      );
    });

    await test('unit totals add up to the plantilla table', async () => {
      const [[{ c: plantillaRows }]] = await pool.query(
        'SELECT COUNT(*) AS c FROM plantilla_information'
      );
      const reported = units.reduce((total, unit) => total + unit.plantillaItems.length, 0);
      assert.strictEqual(reported, Number(plantillaRows));
    });




    console.log(`\n${passed} organizational unit tests passed.`);
  } finally {
    await pool.end();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
