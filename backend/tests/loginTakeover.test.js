// ALREADY_LOGGED_IN recovery — end-to-end checks.
//   1. a session held by another device blocks the second login (409)
//   2. a wrong password cannot take the session over (401, first session alive)
//   3. the correct password with takeOver=1 revokes that session and signs in
//   4. the previous cookie stops working
// Run with:  node tests/loginTakeover.test.js
// Target another schema with ENV_FILE=.env.test
const path = require('node:path');
require('dotenv').config({ path: process.env.ENV_FILE || path.resolve(__dirname, '..', '.env.local') });
const assert = require('node:assert');

const ROOT = path.join(__dirname, '..');
const bcrypt = require('bcryptjs');
const { pool } = require(path.join(ROOT, 'config', 'db'));

const PORT = 5099;
const BASE = `http://127.0.0.1:${PORT}`;
const EMAIL = 'takeover.test@hrsystem.local';
const PASSWORD = 'TestPass123!';

let server;
let failed = 0;

function startServer() {
  const app = require(path.join(ROOT, 'app'));
  return new Promise((resolve) => {
    server = app.listen(PORT, () => resolve());
  });
}

function stopServer() {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function call(method, url, body, cookie) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, setCookie: res.headers.get('set-cookie') || null };
}

function check(cond, label) {
  console.log(`${cond ? 'ok' : 'FAIL'} - ${label}`);
  if (!cond) failed += 1;
}

const sidOf = (setCookie) => (setCookie ? setCookie.split(';')[0] : null);

async function main() {
  const hash = await bcrypt.hash(PASSWORD, 10);
  await pool.execute(
    "INSERT INTO users (email, name, password_hash, role, status, email_verified) VALUES (?, 'Takeover Test', ?, 'user', 'active', 1) ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'active', current_session_id = NULL",
    [EMAIL, hash],
  );

  await startServer();

  // ── 1. first device holds the session, second is refused ────────────────
  const first = await call('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD });
  check(first.status === 200, `first login 200 (got ${first.status})`);
  const firstCookie = sidOf(first.setCookie);
  check((await call('GET', '/api/auth/me', null, firstCookie)).status === 200, 'first device is signed in');

  const blocked = await call('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD });
  check(blocked.status === 409, `second login refused with 409 (got ${blocked.status})`);

  // ── 2. a wrong password cannot take the session over ────────────────────
  const wrong = await call('POST', '/api/auth/login', {
    email: EMAIL,
    password: 'WrongPass123!',
    takeOver: true,
  });
  check(wrong.status === 401, `takeover with a wrong password is 401 (got ${wrong.status})`);
  check((await call('GET', '/api/auth/me', null, firstCookie)).status === 200, 'the first session survives a failed takeover');

  // ── 3. the correct password with takeOver revokes it and signs in ───────
  const takeover = await call('POST', '/api/auth/login', {
    email: EMAIL,
    password: PASSWORD,
    takeOver: true,
  });
  check(takeover.status === 200, `takeover login 200 (got ${takeover.status})`);
  const secondCookie = sidOf(takeover.setCookie);
  check((await call('GET', '/api/auth/me', null, secondCookie)).status === 200, 'the new device is signed in');

  // ── 4. the previous device's cookie is dead ─────────────────────────────
  check((await call('GET', '/api/auth/me', null, firstCookie)).status === 401, 'the old session is revoked');

  await call('POST', '/api/auth/logout', null, secondCookie);
  await stopServer();

  await pool.execute('DELETE FROM users WHERE email = ?', [EMAIL]);
  await pool.execute('DELETE FROM hris_sessions WHERE data LIKE ?', [`%${EMAIL}%`]);
  console.log(failed === 0 ? '\nall checks passed' : `\n${failed} check(s) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('TEST ERROR:', err);
  try { await stopServer(); } catch { /* already stopped */ }
  process.exit(1);
});
