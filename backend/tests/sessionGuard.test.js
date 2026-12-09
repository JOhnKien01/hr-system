// Session guard — the data routes (employees, history, notifications) must
// refuse a request that has no signed-in session, and accept one that does.
//
// Run with:  node tests/sessionGuard.test.js
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const app = require('../app');

<<<<<<< HEAD
const PORT = 5099;
=======
const PORT = 5100;
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
const BASE = `http://127.0.0.1:${PORT}`;
const EMAIL = 'session-guard-check@hrsystem.local';
const PASSWORD = 'GuardCheck123!';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

function cookieOf(res) {
  const raw = res.headers.getSetCookie
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')];
  return raw.filter(Boolean).map((c) => c.split(';')[0]).join('; ');
}

async function get(path, cookie) {
  const res = await fetch(`${BASE}${path}`, {
    headers: cookie ? { Cookie: cookie } : {},
  });
  return { status: res.status };
}

const server = app.listen(PORT, async () => {
  const { pool } = require('../config/db');
  try {
    // ── Without a session ───────────────────────────────────────────────────
    console.log('no session');
    for (const path of [
      '/api/employees',
      '/api/employees/contract',
      '/api/employees/dropdowns',
      '/api/employees/dashboard-stats',
      '/api/employees/state/archived',
      '/api/employees/state/trash',
      '/api/activity-logs',
      '/api/notifications',
    ]) {
      const res = await get(path);
      test(`${path} is refused without a session`, () => {
        assert.strictEqual(res.status, 401);
      });
    }

    const create = await fetch(`${BASE}/api/employees`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firstName: 'No', lastName: 'Session' }),
    });
    test('POST /api/employees is refused without a session', () => {
      assert.strictEqual(create.status, 401);
    });

    // ── With a session ──────────────────────────────────────────────────────
    const hash = await bcrypt.hash(PASSWORD, 10);
    await pool.execute('DELETE FROM users WHERE email = ?', [EMAIL]);
    await pool.execute(
      "INSERT INTO users (email, name, password_hash, role, status, email_verified) VALUES (?, 'Guard Check', ?, 'admin', 'active', 1)",
      [EMAIL, hash]
    );

    const login = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    const cookie = cookieOf(login);
    test('login issues a session cookie', () => {
      assert.strictEqual(login.status, 200);
      assert.ok(cookie);
    });

    console.log('signed in');
    for (const path of ['/api/employees', '/api/employees/dropdowns', '/api/activity-logs']) {
      const res = await get(path, cookie);
      test(`${path} is served with a session`, () => {
        assert.strictEqual(res.status, 200);
      });
    }
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    const { pool } = require('../config/db');
    await pool.execute('DELETE FROM users WHERE email = ?', [EMAIL]);
    await pool.end();
    server.close();
    console.log(`\n${passed} passed`);
    process.exit(process.exitCode || 0);
  }
});
