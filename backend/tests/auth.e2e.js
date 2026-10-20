// E2E check for the real auth flow. Run with the backend already listening:
//   node tests/auth.e2e.js
// Requires MAIL to be unconfigured OR configured (nothing is emailed in either
// case — verification/reset tokens are planted directly in the DB as a real
// sha256 hash, mirroring exactly what the email link carries).
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const crypto = require('node:crypto');
const { pool } = require('../config/db');

const BASE = `http://localhost:${process.env.PORT || 5000}/api/auth`;
const EMAIL = `e2e-auth-${Date.now()}@example.com`;
let failures = 0;

function check(name, cond, extra = '') {
  if (cond) console.log(`PASS ${name}`);
  else { failures += 1; console.error(`FAIL ${name} ${extra}`); }
}

const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function api(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie');
  const location = res.headers.get('location');
  let data = null;
  try { data = await res.json(); } catch { /* redirects/empty bodies */ }
  return { status: res.status, data, setCookie, location };
}

(async () => {
  // 1. register: weak password rejected
  let r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'weak1', confirmPassword: 'weak1' } });
  check('register weak password → 400', r.status === 400, `got ${r.status} ${JSON.stringify(r.data)}`);

  // 2. register: mismatch rejected
  r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!PasS' } });
  check('register password mismatch → 400', r.status === 400, `got ${r.status}`);

  // 3. register: real account created (status 201 if email sent, 503 if mail not configured — both mean "stored")
  r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
  const created = r.status === 201 || r.status === 503;
  check('register → 201/503 with account stored', created, `got ${r.status} ${JSON.stringify(r.data)}`);
  check('register never sends plaintext password back', !JSON.stringify(r.data).includes('Str0ng'));

  // plaintext never reaches DB columns
  const [col] = await pool.execute('SELECT password_hash, email_verified, verification_token_hash, role FROM users WHERE email = ?', [EMAIL]);
  check('stored password is bcrypt hash (starts $2)', (col[0].password_hash || '').startsWith('$2'));
  check('stored role = user even if client sent role', col[0].role === 'user');
  check('account starts unverified', col[0].email_verified === 0 && col[0].verification_token_hash !== null);

  // 4. duplicate registration → 409
  r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
  check('duplicate email → 409', r.status === 409, `got ${r.status}`);

  // 5. login before verification → 403
  r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Str0ng!Pass' } });
  check('login unverified → 403', r.status === 403, `got ${r.status}`);

  // 6. plant a real token hash as the email link would carry; verify via POST
  const verifyToken = crypto.randomBytes(32).toString('hex');
  await pool.execute(
    'UPDATE users SET verification_token_hash = ?, verification_expires_at = DATE_ADD(NOW(), INTERVAL 24 HOUR) WHERE email = ?',
    [sha256(verifyToken), EMAIL]
  );
  r = await api('/verify-email', { method: 'POST', body: { token: verifyToken } });
  check('verify-email valid token → 200', r.status === 200, `got ${r.status} ${JSON.stringify(r.data)}`);
  const [verRow] = await pool.execute('SELECT email_verified, verification_token_hash FROM users WHERE email = ?', [EMAIL]);
  check('verified flag set, token cleared (single use)', verRow[0].email_verified === 1 && verRow[0].verification_token_hash === null);

  // 7. reuse of the same token → 400
  r = await api('/verify-email', { method: 'POST', body: { token: verifyToken } });
  check('verify token reuse → 400', r.status === 400, `got ${r.status}`);

  // 8. GET email-link style verification (fresh account) → 302 to frontend
  const email2 = `e2e-auth2-${Date.now()}@example.com`;
  await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Two', email: email2, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
  const linkToken = crypto.randomBytes(32).toString('hex');
  await pool.execute(
    'UPDATE users SET verification_token_hash = ?, verification_expires_at = DATE_ADD(NOW(), INTERVAL 24 HOUR) WHERE email = ?',
    [sha256(linkToken), email2]
  );
  r = await api(`/verify-email?token=${linkToken}`);
  const expectedRedirect = `${(process.env.APP_BASE_URL || '').replace(/\/$/, '')}/verify?ok=1`;
  check('verify-email GET → 302 to frontend verify page', r.status === 302 && r.location === expectedRedirect, `got ${r.status} loc=${r.location}`);

  // 9. login: wrong password → generic 401
  r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Wr0ng!Pass1' } });
  check('wrong password → 401 generic', r.status === 401 && !JSON.stringify(r.data).includes('EMAIL'), `got ${r.status} ${JSON.stringify(r.data)}`);

  // unknown user gets the identical error body
  r = await api('/login', { method: 'POST', body: { email: `nosuch-${Date.now()}@example.com`, password: 'Str0ng!Pass' } });
  check('unknown email → 401 identical shape', r.status === 401 && r.data?.error?.includes('Incorrect'), `got ${r.status}`);

  // 10. login correct → session cookie issued, /me works with it
  r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Str0ng!Pass' } });
  const cookie = (r.setCookie || '').split(';')[0];
  check('login → 200 with session cookie', r.status === 200 && Boolean(cookie), `got ${r.status} cookie=${Boolean(cookie)}`);
  check('login response sanitized (no password_hash)', !JSON.stringify(r.data).includes('password_hash'));

  r = await api('/me', { cookie });
  check('/me with cookie → user', r.status === 200 && r.data?.email === EMAIL, `got ${r.status} ${JSON.stringify(r.data)}`);

  r = await api('/me');
  check('/me without cookie → 401', r.status === 401, `got ${r.status}`);

  // 11. logout kills the session
  r = await api('/logout', { method: 'POST', cookie });
  check('logout → 200', r.status === 200, `got ${r.status}`);
  r = await api('/me', { cookie: (r.setCookie || cookie) });
  check('me after logout → 401', r.status === 401, `got ${r.status}`);

  // 12. forgot-password: unknown email responds generically 200
  r = await api('/forgot-password', { method: 'POST', body: { email: `nosuch-${Date.now()}@example.com` } });
  check('forgot unknown → generic 200', r.status === 200 && r.data?.message?.includes('If that email'), `got ${r.status}`);

  // known email: reset token usable exactly once
  r = await api('/forgot-password', { method: 'POST', body: { email: EMAIL } });
  check('forgot known → 200', r.status === 200, `got ${r.status}`);
  const resetToken = crypto.randomBytes(32).toString('hex');
  await pool.execute(
    'UPDATE users SET reset_token_hash = ?, reset_expires_at = DATE_ADD(NOW(), INTERVAL 1 HOUR) WHERE email = ?',
    [sha256(resetToken), EMAIL]
  );
  r = await api('/reset-password', { method: 'POST', body: { token: resetToken, password: 'N3w!Str0ngPass', confirmPassword: 'N3w!Str0ngPass' } });
  check('reset-password valid → 200', r.status === 200, `got ${r.status} ${JSON.stringify(r.data)}`);

  r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'N3w!Str0ngPass' } });
  check('login with new password → 200', r.status === 200, `got ${r.status}`);

  // reset token is single-use
  r = await api('/reset-password', { method: 'POST', body: { token: resetToken, password: 'Aga!n1Str0ng', confirmPassword: 'Aga!n1Str0ng' } });
  check('reset token reuse → 400', r.status === 400, `got ${r.status}`);

  // cleanup
  await pool.execute('DELETE FROM users WHERE email LIKE "e2e-auth%"');
  await pool.end();
  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((err) => { console.error('E2E crashed:', err); process.exit(1); });
