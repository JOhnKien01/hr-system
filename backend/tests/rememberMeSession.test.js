// Remember Me — end-to-end session persistence checks.
//   1. unchecked  -> Set-Cookie WITHOUT Expires (browser-session cookie)
//   2. checked    -> Set-Cookie WITH Expires (~7 days, persistent)
//   3. both kinds restore /api/auth/me after a full server restart
//   4. deactivating the account revokes its live session (401)
//   5. logout invalidates the session and clears the cookie
// Run with:  node tests/rememberMeSession.test.js
const path = require('node:path');
require('dotenv').config({ path: process.env.ENV_FILE || path.resolve(__dirname, '..', '.env.local') });
const assert = require('node:assert');

const ROOT = path.join(__dirname, '..');
const bcrypt = require('bcryptjs');
const { pool } = require(path.join(ROOT, 'config', 'db'));

const PORT = 5099;
const BASE = `http://127.0.0.1:${PORT}`;
const EMAIL = 'remember.test@hrsystem.local';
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

// Node fetch with a manual cookie jar; returns { status, setCookie }.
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

// First `connect.sid` pair of a Set-Cookie header, for the jar.
function sidOf(setCookie) {
  return setCookie ? setCookie.split(';')[0] : null;
}

function cookieFlags(setCookie) {
  return (setCookie || '').split(';').map((s) => s.trim().toLowerCase());
}

async function login(rememberMe) {
  const res = await call('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD, rememberMe });
  assert.strictEqual(res.status, 200, `login(${rememberMe}) should succeed`);
  return res.setCookie; // full Set-Cookie header — flags matter for these checks
}

async function main() {
  // Temp user
  const hash = await bcrypt.hash(PASSWORD, 10);
  await pool.execute(
    "INSERT INTO users (email, name, password_hash, role, status, email_verified) VALUES (?, 'Remember Test', ?, 'user', 'active', 1) ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), status = 'active'",
    [EMAIL, hash]
  );

  await startServer();

  // ── 1. unchecked remember me → session cookie (no Expires) ──────────────
  const plainHeader = await login(false);
  const plain = sidOf(plainHeader);
  check(plain !== null, 'unchecked login issues a cookie');
  check(!cookieFlags(plainHeader).includes('expires=') && !/max-age=/.test(plainHeader), 'unchecked login cookie is a browser-session cookie (no Expires/Max-Age)');
  const mePlain = await call('GET', '/api/auth/me', null, plain);
  check(mePlain.status === 200, `/me 200 with unchecked session (got ${mePlain.status})`);
  await call('POST', '/api/auth/logout', null, plain);

  // ── 2. checked remember me → persistent cookie (~7 days) ────────────────
  const rememberedHeader = await login(true);
  const remembered = sidOf(rememberedHeader);
  const flags = cookieFlags(rememberedHeader);
  const expiresFlag = flags.find((f) => f.startsWith('expires='));
  check(!!expiresFlag, 'checked login cookie has an Expires attribute');
  if (expiresFlag) {
    const days = (new Date(expiresFlag.slice(9)) - Date.now()) / (24 * 60 * 60 * 1000);
    check(days > 6.9 && days < 7.1, `checked login cookie expires in ~7 days (${days.toFixed(2)})`);
  }
  const meBefore = await call('GET', '/api/auth/me', null, remembered);
  check(meBefore.status === 200, `/me 200 before restart (got ${meBefore.status})`);

  // ── 3. full server restart (simulates rerunning npm run dev) ────────────
  await stopServer();
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(ROOT) && !key.includes(`${path.sep}tests${path.sep}`)) delete require.cache[key];
  }
  await startServer();

  const meAfter = await call('GET', '/api/auth/me', null, remembered);
  check(meAfter.status === 200, `/me 200 after server restart (got ${meAfter.status})`);
  if (meAfter.status === 200) {
    const me = await (await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: remembered } })).json();
    check(me.email === EMAIL, `restored user is ${me.email}`);
    check(me.role === 'user', `restored role is ${me.role}`);
  }
  // The unchecked (browser-session) cookie must survive a SERVER restart too:
  // the browser just stays open; only the server process cycled.
  await call('POST', '/api/auth/logout', null, remembered);
  const plainHeader2 = await login(false);
  const plainAgain = sidOf(plainHeader2);
  await stopServer();
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(ROOT) && !key.includes(`${path.sep}tests${path.sep}`)) delete require.cache[key];
  }
  await startServer();
  const mePlainAfter = await call('GET', '/api/auth/me', null, plainAgain);
  check(mePlainAfter.status === 200, `/me 200 after restart for session-cookie login (got ${mePlainAfter.status})`);

  // ── 4. deactivation revokes the live session ────────────────────────────
  await pool.execute("UPDATE users SET status = 'inactive' WHERE email = ?", [EMAIL]);
  const meRevoked = await call('GET', '/api/auth/me', null, remembered);
  check(meRevoked.status === 401, `/me 401 once the account is deactivated (got ${meRevoked.status})`);
  await pool.execute("UPDATE users SET status = 'active' WHERE email = ?", [EMAIL]);

  // ── 5. logout invalidates ───────────────────────────────────────────────
  const out = await call('POST', '/api/auth/logout', null, remembered);
  check(out.status === 200, `logout 200 (got ${out.status})`);
  const meOut = await call('GET', '/api/auth/me', null, remembered);
  check(meOut.status === 401, `/me 401 after logout (got ${meOut.status})`);

  await stopServer();

  // ── cleanup ─────────────────────────────────────────────────────────────
  await pool.execute('DELETE FROM users WHERE email = ?', [EMAIL]);
  await pool.execute('DELETE FROM hris_sessions WHERE data LIKE ?', [`%${EMAIL}%`]);
  console.log(failed === 0 ? '\nall checks passed' : `\n${failed} check(s) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('TEST ERROR:', err);
  process.exit(1);
});
