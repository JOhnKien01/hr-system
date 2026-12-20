// Mail-FAILURE path for the registration/verification flow.
//
//   node tests/auth.mailFailure.e2e.js
//
// The backend must be started with a mail configuration that cannot deliver
// (e.g. EMAIL_PORT=1 — connection refused). This test proves that:
//   - registration still stores the account, PENDING (never verified)
//   - the response reports honestly that the code was NOT sent
//   - a duplicate registration does not create a second account
//   - resending reports the failure instead of faking success
//   - the account cannot log in while it is pending
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const crypto = require('node:crypto');
const { pool } = require('../config/db');

const BASE = `http://localhost:${process.env.PORT || 5000}/api/auth`;
const EMAIL = `e2e-mailfail-${Date.now()}@example.com`;
let failures = 0;

function check(name, cond, extra = '') {
  if (cond) console.log(`PASS ${name}`);
  else { failures += 1; console.error(`FAIL ${name} ${extra}`); }
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  return { status: res.status, data };
}

(async () => {
  try {
    // The suite needs the normal verified flow; without an active account the
    // first-run bootstrap would activate this registration instead of leaving
    // it pending.
    const [activeRows] = await pool.execute("SELECT id FROM users WHERE status = 'active' LIMIT 1");
    if (activeRows.length === 0) {
      await pool.execute(
        "INSERT INTO users (email, name, password_hash, role, status, email_verified) VALUES (?, 'E2E Guard', NULL, 'user', 'active', 1)",
        [`e2e-mailfail-guard-${Date.now()}@example.com`]
      );
    }

    // 1. registration with a broken mail service → 503, account preserved
    let r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Fail', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
    check('register with a failing mail service → 503', r.status === 503, `got ${r.status} ${JSON.stringify(r.data)}`);
    check('register reports the code was NOT sent', r.data?.emailSent === false, JSON.stringify(r.data));
    check('register reports the registration is pending', r.data?.pending === true, JSON.stringify(r.data));
    check('the message points at a resend action', /resend/i.test(String(r.data?.message || '')), JSON.stringify(r.data));

    const [col] = await pool.execute('SELECT email_verified, status, verification_code_hash FROM users WHERE email = ?', [EMAIL]);
    check('the pending account is preserved', col.length === 1, `got ${col.length} rows`);
    check('the pending account is not verified', col[0].email_verified === 0);
    check('the pending account is pending_verification', col[0].status === 'pending_verification', `got ${col[0].status}`);

    // 2. a retry (duplicate registration) must not create a second account
    r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Fail', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
    check('retry after a mail failure → 503/200 (not 409)', r.status === 503 || r.status === 200, `got ${r.status} ${JSON.stringify(r.data)}`);
    check('retry reports the code was NOT sent', r.data?.emailSent === false, JSON.stringify(r.data));
    const [dup] = await pool.execute('SELECT COUNT(*) AS c FROM users WHERE email = ?', [EMAIL]);
    check('retry creates no second account', dup[0].c === 1, `got ${dup[0].c}`);

    // 3. resending reports the failure honestly
    r = await api('/resend-verification', { method: 'POST', body: { email: EMAIL } });
    check('resend with a failing mail service → 503', r.status === 503, `got ${r.status} ${JSON.stringify(r.data)}`);
    check('resend reports the code was NOT sent', r.data?.emailSent === false, JSON.stringify(r.data));

    // 4. a pending account cannot sign in
    r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Str0ng!Pass' } });
    check('pending account cannot log in → 403', r.status === 403, `got ${r.status} ${JSON.stringify(r.data)}`);

    // 5. once the mail service works again, a resend delivers a usable PIN
    const pin = '445566';
    await pool.execute(
      "UPDATE users SET verification_code_hash = ?, verification_code_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE), verification_attempts = 0, verification_resend_count = 0, verification_last_sent_at = NULL WHERE email = ?",
      [crypto.createHash('sha256').update(pin).digest('hex'), EMAIL]
    );
    r = await api('/verify-email', { method: 'POST', body: { email: EMAIL, code: pin } });
    check('the pending account can be verified once a code exists', r.status === 200, `got ${r.status} ${JSON.stringify(r.data)}`);
    const [after] = await pool.execute('SELECT email_verified, status FROM users WHERE email = ?', [EMAIL]);
    check('the verified account waits for admin approval', after[0].email_verified === 1 && after[0].status === 'pending_approval', `got ${after[0].status}`);

    // cleanup
    await pool.execute('DELETE FROM users WHERE email LIKE "e2e-mailfail%"');
  } catch (err) {
    failures += 1;
    console.error('test crashed:', err);
  } finally {
    await pool.end();
  }

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
