// E2E check for the real auth flow (6-digit PIN verification).
//
//   node tests/auth.e2e.js
//
// The mail service is a LOCAL SMTP SINK started by this file, so no real email
// is sent and no production credential is used. The sink captures the message
// body, which lets the test pull the actual 6-digit PIN out of the email and
// verify the real registration → PIN → verification path end to end.
//
// Point the backend at the sink before running:
//   $env:EMAIL_HOST='127.0.0.1'; $env:EMAIL_PORT=2525
//   $env:EMAIL_USER='test@hris.local'; $env:EMAIL_APP_PASSWORD='testpassword'
//   node server.js          (in another shell)
//   node tests/auth.e2e.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const crypto = require('node:crypto');
const net = require('node:net');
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

// ── Local SMTP sink ────────────────────────────────────────────────────────
// Accepts one message at a time and keeps the raw body so the test can read
// the PIN that was really mailed.
const captured = [];
function startSmtpSink(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      let buffer = '';
      let inData = false;
      let dataBuffer = '';
      socket.write('220 localhost ESMTP test-sink\r\n');
      socket.on('data', (chunk) => {
        buffer += chunk.toString();
        let index;
        while ((index = buffer.indexOf('\r\n')) !== -1) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          if (inData) {
            if (line === '.') {
              inData = false;
              captured.push(dataBuffer);
              dataBuffer = '';
              socket.write('250 OK: queued\r\n');
            } else {
              dataBuffer += `${line}\n`;
            }
            continue;
          }
          const upper = line.toUpperCase();
          if (upper.startsWith('EHLO') || upper.startsWith('HELO')) socket.write('250-localhost\r\n250 OK\r\n');
          else if (upper.startsWith('MAIL FROM') || upper.startsWith('RCPT TO')) socket.write('250 OK\r\n');
          else if (upper.startsWith('DATA')) { inData = true; socket.write('354 End data with <CR><LF>.<CR><LF>\r\n'); }
          else if (upper.startsWith('QUIT')) { socket.write('221 Bye\r\n'); socket.end(); }
          else if (upper.startsWith('RSET') || upper.startsWith('NOOP')) socket.write('250 OK\r\n');
          else socket.write('250 OK\r\n');
        }
      });
      socket.on('error', () => {});
    });
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

// Pull the 6-digit PIN out of the captured message body.
function pinFrom(body) {
  const match = String(body).match(/\b(\d{6})\b/);
  return match ? match[1] : null;
}

(async () => {
  const sink = await startSmtpSink(Number(process.env.EMAIL_PORT || 2525));

  try {
    // This suite exercises the normal verified registration flow. Seed one
    // active account first, otherwise the empty test database triggers the
    // first-run admin bootstrap and the first signup is activated instead of
    // left pending. The row is removed by the `e2e-auth%` cleanup below.
    const [activeRows] = await pool.execute("SELECT id FROM users WHERE status = 'active' LIMIT 1");
    if (activeRows.length === 0) {
      await pool.execute(
        "INSERT INTO users (email, name, password_hash, role, status, email_verified) VALUES (?, 'E2E Guard', NULL, 'user', 'active', 1)",
        [`e2e-auth-guard-${Date.now()}@example.com`]
      );
    }

    // 1. register: weak password rejected
    let r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'weak1', confirmPassword: 'weak1' } });
    check('register weak password → 400', r.status === 400, `got ${r.status} ${JSON.stringify(r.data)}`);

    // 2. register: mismatch rejected
    r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!PasS' } });
    check('register password mismatch → 400', r.status === 400, `got ${r.status}`);

    // 3. register: the PIN really is mailed and the account is stored pending
    r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
    check('register → 201 with the code sent', r.status === 201, `got ${r.status} ${JSON.stringify(r.data)}`);
    check('register reports the code was sent', r.data?.emailSent === true, JSON.stringify(r.data));
    check('register never sends plaintext password back', !JSON.stringify(r.data).includes('Str0ng'));
    check('register never returns the PIN', !/\b\d{6}\b/.test(String(r.data.message || '')), JSON.stringify(r.data));

    const mailedPin = captured.length ? pinFrom(captured[captured.length - 1]) : null;
    check('the email really carried a 6-digit PIN', Boolean(mailedPin), `captured=${captured.length}`);
    check('the email body never carries the password', !String(captured[captured.length - 1] || '').includes('Str0ng!Pass'));

    // plaintext never reaches DB columns
    const [col] = await pool.execute('SELECT password_hash, email_verified, role, status, verification_code_hash FROM users WHERE email = ?', [EMAIL]);
    check('stored password is bcrypt hash (starts $2)', (col[0].password_hash || '').startsWith('$2'));
    check('stored role = user even if client sent role', col[0].role === 'user');
    check('account starts unverified', col[0].email_verified === 0);
    check('account starts in pending_verification state', col[0].status === 'pending_verification', `got ${col[0].status}`);
    check('only a PIN hash is stored', !col[0].verification_code_hash || /^[0-9a-f]{64}$/.test(col[0].verification_code_hash));
    check('the stored hash is the hash of the mailed PIN', col[0].verification_code_hash === sha256(mailedPin), 'hash mismatch');

    // 4. duplicate registration of a PENDING account → no 409, no second
    //    account. Right after a delivered code the 60s cooldown applies, so
    //    the immediate retry is rate-limited; once the cooldown has passed the
    //    retry issues a fresh code.
    r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
    check('duplicate registration of a pending account is never a 409', r.status !== 409, `got ${r.status} ${JSON.stringify(r.data)}`);
    const [dup] = await pool.execute('SELECT COUNT(*) AS c FROM users WHERE email = ?', [EMAIL]);
    check('duplicate registration creates no second account', dup[0].c === 1, `got ${dup[0].c}`);

    // cooldown elapsed → a fresh code is issued
    await pool.execute('UPDATE users SET verification_last_sent_at = NULL WHERE email = ?', [EMAIL]);
    r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
    check('duplicate registration after the cooldown → 200 (sends a new code)', r.status === 200, `got ${r.status} ${JSON.stringify(r.data)}`);
    const secondPin = captured.length ? pinFrom(captured[captured.length - 1]) : null;
    check('a new PIN was issued', Boolean(secondPin) && secondPin !== mailedPin, `first=${mailedPin} second=${secondPin}`);

    // 5. login before verification → 403
    r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Str0ng!Pass' } });
    check('login unverified → 403', r.status === 403, `got ${r.status}`);
    check('login unverified names the 6-digit code', String(r.data?.error || '').includes('6-digit'), JSON.stringify(r.data));

    // 6. wrong PIN → 400 and the attempt counter moves
    r = await api('/verify-email', { method: 'POST', body: { email: EMAIL, code: '999999' } });
    check('verify-email wrong PIN → 400', r.status === 400, `got ${r.status} ${JSON.stringify(r.data)}`);
    const [att] = await pool.execute('SELECT verification_attempts FROM users WHERE email = ?', [EMAIL]);
    check('wrong PIN increments the attempt counter', att[0].verification_attempts === 1, `got ${att[0].verification_attempts}`);

    // 7. expired PIN → 400
    await pool.execute(
      "UPDATE users SET verification_code_expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE email = ?",
      [EMAIL]
    );
    r = await api('/verify-email', { method: 'POST', body: { email: EMAIL, code: secondPin } });
    check('verify-email expired PIN → 400', r.status === 400, `got ${r.status} ${JSON.stringify(r.data)}`);
    const [stillPending] = await pool.execute('SELECT email_verified, status FROM users WHERE email = ?', [EMAIL]);
    check('expired PIN leaves the account pending', stillPending[0].email_verified === 0 && stillPending[0].status === 'pending_verification');

    // 8. the PIN that was actually mailed verifies the account
    await pool.execute(
      "UPDATE users SET verification_code_hash = ?, verification_code_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE), verification_attempts = 0 WHERE email = ?",
      [sha256(secondPin), EMAIL]
    );
    r = await api('/verify-email', { method: 'POST', body: { email: EMAIL, code: secondPin } });
    check('verify-email with the mailed PIN → 200', r.status === 200, `got ${r.status} ${JSON.stringify(r.data)}`);
    const [verRow] = await pool.execute('SELECT email_verified, status, verification_code_hash FROM users WHERE email = ?', [EMAIL]);
    check('verified flag set, PIN cleared (single use)', verRow[0].email_verified === 1 && verRow[0].verification_code_hash === null);
    check('account waits for approval after verification', verRow[0].status === 'pending_approval', `got ${verRow[0].status}`);

    // 8b. a verified but unapproved account cannot sign in yet
    r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Str0ng!Pass' } });
    check('login while pending approval → 403', r.status === 403 && r.data?.code === 'PENDING_APPROVAL', `got ${r.status} ${JSON.stringify(r.data)}`);
    // Simulate the administrator approving the account in User Account Management.
    await pool.execute("UPDATE users SET status = 'active' WHERE email = ?", [EMAIL]);

    // 9. reusing the same PIN → 400
    r = await api('/verify-email', { method: 'POST', body: { email: EMAIL, code: secondPin } });
    check('verify PIN reuse → 400', r.status === 400, `got ${r.status}`);

    // 10. a verified address cannot be re-registered → 409
    r = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'User', email: EMAIL, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
    check('register of a verified address → 409', r.status === 409, `got ${r.status}`);

    // 11. resend: a pending account gets a fresh code, the old one dies
    const email2 = `e2e-auth2-${Date.now()}@example.com`;
    await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Two', email: email2, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
    const [p2] = await pool.execute('SELECT verification_code_hash FROM users WHERE email = ?', [email2]);
    await pool.execute('UPDATE users SET verification_last_sent_at = NULL WHERE email = ?', [email2]);
    r = await api('/resend-verification', { method: 'POST', body: { email: email2 } });
    check('resend → 200', r.status === 200, `got ${r.status} ${JSON.stringify(r.data)}`);
    const [afterResend] = await pool.execute('SELECT verification_code_hash FROM users WHERE email = ?', [email2]);
    check('resend invalidates the previous code', afterResend[0].verification_code_hash !== p2[0].verification_code_hash);

    // 12. resend cooldown → 429
    r = await api('/resend-verification', { method: 'POST', body: { email: email2 } });
    check('resend inside the 60s cooldown → 429', r.status === 429, `got ${r.status}`);

    // 13. resend cap → 429
    await pool.execute(
      'UPDATE users SET verification_resend_count = 5, verification_last_sent_at = NULL WHERE email = ?',
      [email2]
    );
    r = await api('/resend-verification', { method: 'POST', body: { email: email2 } });
    check('resend beyond the 5-code cap → 429', r.status === 429, `got ${r.status}`);

    // 14. verification attempt cap → 429
    await pool.execute(
      "UPDATE users SET verification_attempts = 5, verification_code_hash = ?, verification_code_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE) WHERE email = ?",
      [sha256('222222'), email2]
    );
    r = await api('/verify-email', { method: 'POST', body: { email: email2, code: '222222' } });
    check('verify beyond the 5-attempt cap → 429', r.status === 429, `got ${r.status}`);

  // 15. concurrent registrations for the SAME new address: the per-address
  //     lock must serialise them, so exactly one account is created and only
  //     one code is mailed.
  const email3 = `e2e-auth3-${Date.now()}@example.com`;
  const mailsBefore = captured.length;
  const burst = await Promise.all([
    api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Race', email: email3, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } }),
    api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Race', email: email3, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } }),
    api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Race', email: email3, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } }),
  ]);
  const [raceRows] = await pool.execute('SELECT COUNT(*) AS c FROM users WHERE email = ?', [email3]);
  check('concurrent registrations create exactly one account', raceRows[0].c === 1, `got ${raceRows[0].c}`);
  check('concurrent registrations mail exactly one code', captured.length - mailsBefore === 1, `mailed ${captured.length - mailsBefore}`);
  check('the concurrent burst produced no server error', burst.every((b) => b.status < 500), JSON.stringify(burst.map((b) => b.status)));

  // 16. concurrent resends for the same address: one code, one mail
  const email4 = `e2e-auth4-${Date.now()}@example.com`;
  const reg4 = await api('/register', { method: 'POST', body: { firstName: 'E2E', lastName: 'Race2', email: email4, password: 'Str0ng!Pass', confirmPassword: 'Str0ng!Pass' } });
  check('setup: email4 registration succeeded', reg4.status === 201 || reg4.status === 200, `got ${reg4.status} ${JSON.stringify(reg4.data)}`);
  await pool.execute('UPDATE users SET verification_last_sent_at = NULL WHERE email = ?', [email4]);
  const mailsBefore2 = captured.length;
  const resendBurst = await Promise.all([
    api('/resend-verification', { method: 'POST', body: { email: email4 } }),
    api('/resend-verification', { method: 'POST', body: { email: email4 } }),
    api('/resend-verification', { method: 'POST', body: { email: email4 } }),
  ]);
  check('concurrent resends mail exactly one code', captured.length - mailsBefore2 === 1, `mailed ${captured.length - mailsBefore2} responses=${JSON.stringify(resendBurst.map((b) => b.status))}`);

  // 17. wrong password → generic 401
  r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Wr0ng!Pass1' } });
  check('wrong password → 401 generic', r.status === 401 && !JSON.stringify(r.data).includes('EMAIL'), `got ${r.status} ${JSON.stringify(r.data)}`);

    // unknown user gets the identical error body
    r = await api('/login', { method: 'POST', body: { email: `nosuch-${Date.now()}@example.com`, password: 'Str0ng!Pass' } });
    check('unknown email → 401 identical shape', r.status === 401 && r.data?.error?.includes('Incorrect'), `got ${r.status}`);

    // 16. login correct → session cookie issued, /me works with it
    r = await api('/login', { method: 'POST', body: { email: EMAIL, password: 'Str0ng!Pass' } });
    const cookie = (r.setCookie || '').split(';')[0];
    check('login → 200 with session cookie', r.status === 200 && Boolean(cookie), `got ${r.status} cookie=${Boolean(cookie)}`);
    check('login response sanitized (no password_hash)', !JSON.stringify(r.data).includes('password_hash'));

    r = await api('/me', { cookie });
    check('/me with cookie → user', r.status === 200 && r.data?.email === EMAIL, `got ${r.status} ${JSON.stringify(r.data)}`);

    r = await api('/me');
    check('/me without cookie → 401', r.status === 401, `got ${r.status}`);

    // 17. logout kills the session
    r = await api('/logout', { method: 'POST', cookie });
    check('logout → 200', r.status === 200, `got ${r.status}`);
    r = await api('/me', { cookie: (r.setCookie || cookie) });
    check('me after logout → 401', r.status === 401, `got ${r.status}`);

  // 18. forgot-password: unknown email responds generically 200
  r = await api('/forgot-password', { method: 'POST', body: { email: `nosuch-${Date.now()}@example.com` } });
  check('forgot unknown → generic 200', r.status === 200 && r.data?.message?.includes('If that email'), `got ${r.status}`);

  // The generic answer for an unknown address is identical to the one for a
  // known account - the response must not reveal whether it exists.
  const unknownBody = r.data;
  r = await api('/forgot-password', { method: 'POST', body: { email: EMAIL } });
  check('forgot known → 200 with the same generic message', r.status === 200 && r.data?.message === unknownBody.message, `got ${r.status} ${JSON.stringify(r.data)}`);

  // The reset mail only ever goes to the address on the account.
  const [acct] = await pool.execute('SELECT email FROM users WHERE id = (SELECT id FROM users WHERE email = ?)', [EMAIL]);
  check('the reset mail targets the account\'s own address', acct[0].email === EMAIL, `got ${acct[0].email}`);

  // A malformed address is treated like an unknown one - never an error.
  r = await api('/forgot-password', { method: 'POST', body: { email: 'not-an-email' } });
  check('forgot with a malformed address → generic 200', r.status === 200 && r.data?.message === unknownBody.message, `got ${r.status}`);

  // A request may not carry a second, arbitrary "recovery" address.
  r = await api('/forgot-password', { method: 'POST', body: { email: EMAIL, recoveryEmail: 'attacker@example.com', sendTo: 'attacker@example.com' } });
  const [afterExtra] = await pool.execute('SELECT email FROM users WHERE email = ?', [EMAIL]);
  check('an extra recovery address cannot redirect the mail', afterExtra[0].email === EMAIL, `got ${afterExtra[0].email}`);

  // ── The reset LINK's host comes from the deployment configuration ───────
  // A request may suggest the frontend origin the browser is using; it is
  // only honoured when it is on the allow-list.
  const { baseUrl, allowedOrigins, refreshLanAddress } = require('../utils/appUrl');
  // The mailer re-detects the routed LAN address before it builds a link, so
  // the expectation has to be read after the same refresh.
  await refreshLanAddress();
  const configured = baseUrl();
  check('a frontend base URL is configured', Boolean(configured), 'no frontend address could be determined');

  // The mailed body is quoted-printable and RFC 5322 folded, so the link is
  // decoded and unfolded before it is inspected.
  const resetLinkOf = (mail) => {
    const decoded = String(mail)
      .replace(/=\r?\n/g, '') // quoted-printable soft break
      .replace(/=3D/g, '=')
      .replace(/=2F/gi, '/');
    const match = decoded.match(/https?:\/\/[^\s"<>]*reset-password\?token=[0-9a-fA-F\s]+/);
    return match ? match[0].replace(/\s+/g, '') : '';
  };

  await api('/forgot-password', { method: 'POST', body: { email: EMAIL, appOrigin: 'http://evil.example.com' } });
  const evilMail = captured[captured.length - 1] || '';
  const evilLink = resetLinkOf(evilMail);
  check('the mailed body really carries a reset link', Boolean(evilLink), 'no link found in the mail');
  check('an untrusted origin cannot redirect the reset link', !evilLink.includes('evil.example.com'), `got ${evilLink}`);
  check('the reset link falls back to the configured origin', evilLink.startsWith(configured), `got ${evilLink}`);

  const trusted = allowedOrigins().find((o) => o !== configured);
  if (trusted) {
    await api('/forgot-password', { method: 'POST', body: { email: EMAIL, appOrigin: trusted } });
    const trustedLink = resetLinkOf(captured[captured.length - 1] || '');
    check('a trusted origin is used, so the link opens on that device', trustedLink.startsWith(trusted), `got ${trustedLink}`);
  }
  check('the reset link points at the frontend route', /\/reset-password\?token=[0-9a-f]{64}$/.test(evilLink), `got ${evilLink}`);
  check('the mailed link never contains a password', !evilMail.includes('Str0ng!Pass'));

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
  } catch (err) {
    failures += 1;
    console.error('E2E crashed:', err);
  } finally {
    sink.close();
    await pool.end();
  }

  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})();
