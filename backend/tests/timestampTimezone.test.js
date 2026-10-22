// Verifies that the timestamps the API hands out are the true instants, and
// that they land on the right Philippine wall clock in the History Logs.
//
// The server renders a TIMESTAMP in the *session* time zone before sending
// it, so the wire speaks the session zone — not necessarily UTC. The office
// MySQL runs Asia/Manila; Aiven runs UTC. Reading the wire back as UTC
// ('Z') made every timestamp 8 hours late on the office box, so a login at
// 09:36 was shown as 05:36 PM.
//
// The pool pins every session to Philippine time and reads the wire back as
// the same offset. This test proves the parsed Date is the row's own epoch,
// and that the API returns that instant unchanged.
//
// Run with:  node tests/timestampTimezone.test.js
const assert = require('node:assert');
const { pool } = require('../config/db');
const { getActivityLogs } = require('../controllers/activityLogController');

// The application's business time zone: Asia/Manila, a fixed UTC+8 with no
// DST. Pinned here on purpose — the test states the expected value, it does
// not follow whatever the code happens to configure.
const PH_OFFSET = '+08:00';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

const TABLES = [
  { name: 'audit_log', id: 'audit_log_id' },
  { name: 'system_log', id: 'system_log_id' },
];

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.headersSent = true; return this; },
  };
}

// The activity log joins personnel, so the API-level checks need a full app
// database — a partial one would fail on the missing table, not on time.
async function hasFullSchema() {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS c FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'personnel'`,
  );
  return Number(rows[0].c) > 0;
}

(async () => {
  try {
    await test('every pool session runs in Philippine time', async () => {
      const [rows] = await pool.query('SELECT @@session.time_zone AS tz');
      assert.strictEqual(
        rows[0].tz,
        PH_OFFSET,
        `session time zone is ${rows[0].tz}, expected ${PH_OFFSET}`,
      );
    });

    for (const { name, id } of TABLES) {
      await test(`${name}.created_at parses to the row's own epoch`, async () => {
        const [rows] = await pool.query(
          `SELECT created_at, UNIX_TIMESTAMP(created_at) AS epoch
             FROM ${name} ORDER BY ${id} DESC LIMIT 1`,
        );
        if (!rows.length) {
          console.log(`    (${name} is empty - nothing to compare)`);
          return;
        }
        const { created_at, epoch } = rows[0];
        const drift = Math.abs(created_at.getTime() / 1000 - epoch);
        assert.ok(
          drift < 1,
          `drift ${drift}s — parsed ${created_at.toISOString()} but the row is epoch ${epoch}`,
        );
      });
    }

    await test('the API returns each event\'s true instant', async () => {
      if (!(await hasFullSchema())) {
        console.log('    (no personnel table - API checks skipped)');
        return;
      }
      const res = mockRes();
      await getActivityLogs({}, res);
      assert.strictEqual(res.statusCode, 200);

      const [rows] = await pool.query(
        `SELECT a.audit_log_id AS id, a.created_at, UNIX_TIMESTAMP(a.created_at) AS epoch
           FROM audit_log a ORDER BY a.audit_log_id DESC LIMIT 1`,
      );
      if (!rows.length) {
        console.log('    (audit_log is empty - nothing to compare)');
        return;
      }
      const row = rows[0];
      const event = res.body.events.find((e) => e.id === `a-${row.id}`);
      assert.ok(event, `event a-${row.id} missing from the API response`);
      const drift = Math.abs(new Date(event.timestamp).getTime() / 1000 - row.epoch);
      assert.ok(
        drift < 1,
        `drift ${drift}s — API sent ${event.timestamp} but the row is epoch ${row.epoch}`,
      );
    });

    await test('the API sends instants newest first', async () => {
      if (!(await hasFullSchema())) {
        console.log('    (no personnel table - API checks skipped)');
        return;
      }
      const res = mockRes();
      await getActivityLogs({}, res);
      const times = res.body.events.map((e) => new Date(e.timestamp).getTime());
      for (let i = 1; i < times.length; i += 1) {
        assert.ok(
          times[i] <= times[i - 1],
          `event ${i} (${times[i]}) is newer than event ${i - 1} (${times[i - 1]})`,
        );
      }
    });

    console.log(`\n${passed} timestamp time zone tests passed.`);
  } finally {
    await pool.end();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
