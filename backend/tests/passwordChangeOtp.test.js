// Account password change: backend-enforced email OTP second factor.
//
// The real account router runs in a real Express app; the DB, mailer, session
// store and auth helpers are stubbed. This pins what cannot be enforced in the
// browser: 5-minute expiry, DB-backed cooldown/budget, attempt lock, HMAC
// verification, code consumption, single-use session-bound auth token and
// session revocation.
//
// Run with:  node tests/passwordChangeOtp.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const crypto = require('node:crypto');
const express = require('express');

process.env.SESSION_SECRET ||= 'test-only-session-secret-for-otp-hmac';
const SESSION_SECRET = process.env.SESSION_SECRET;

const CURRENT_PASSWORD = 'OldPass1!';
const NEW_PASSWORD = 'NewPass2!';
const EMAIL = 'user@dotr.gov.ph';
const hmac = (value) => crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('hex');
const otpHash = (code) => hmac(`pwotp:${code}`);
const authHash = (token, sessionId) => hmac(`pwauth:${token}:${sessionId}`);

let row;
let mailedCodes;
let revoked;
let mailFails;
let activeSessionId;
// A fresh id per test keeps express-rate-limit buckets independent without
// changing production limits just to make the suite repeatable.
let userId = 42;

function freshRow() {
  return {
    email: EMAIL,
    emailVerified: 1,
    otpHash: null,
    expiresAt: 0,
    attempts: 0,
    lastSent: 0,
    lockedUntil: 0,
    authHash: null,
    authExpiresAt: 0,
    authSession: null,
    requestCount: 0,
    requestWindowStart: 0,
    passwordHash: 'old-bcrypt-hash',
  };
}

function windowExpired() {
  return !row.requestWindowStart || row.requestWindowStart < Date.now() - 60 * 60 * 1000;
}

const connection = {
  async beginTransaction() {},
  async commit() {},
  async rollback() {},
  async release() {},
  async execute(sql, params = []) {
    if (sql.includes('SELECT password_change_auth_hash')) {
      return [[{
        password_change_auth_hash: row.authHash,
        auth_fresh: row.authExpiresAt > Date.now() ? 1 : 0,
      }]];
    }
    if (sql.includes('FOR UPDATE')) {
      return [[{
        password_change_otp_hash: row.otpHash,
        password_change_otp_attempts: row.attempts,
        otp_locked: row.lockedUntil > Date.now() ? 1 : 0,
        otp_fresh: row.expiresAt > Date.now() ? 1 : 0,
      }]];
    }
    if (sql.includes('password_change_otp_attempts = ?')) {
      row.attempts = params[0];
      if (row.attempts >= 5) row.lockedUntil = Date.now() + 15 * 60 * 1000;
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('password_change_auth_hash = ?')) {
      // /verify consumes the code and stores the session-bound auth verifier.
      row.otpHash = null;
      row.expiresAt = 0;
      row.attempts = 0;
      row.lockedUntil = 0;
      row.lastSent = 0;
      row.authHash = params[0];
      row.authExpiresAt = Date.now() + 5 * 60 * 1000;
      row.authSession = activeSessionId;
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('password_hash = ?')) {
      row.passwordHash = params[0];
      row.authHash = null;
      row.authExpiresAt = 0;
      return [{ affectedRows: 1 }];
    }
    return [{ affectedRows: 1 }];
  },
};

const fakePool = {
  async execute(sql, params = []) {
    if (sql.includes('SELECT email, email_verified FROM users WHERE id = ?')) {
      return [[{ email: row.email, email_verified: row.emailVerified }]];
    }
    if (sql.includes('AS cooling')) {
      return [[{
        cooling: row.lastSent && Date.now() - row.lastSent < 60 * 1000 ? 1 : 0,
        budget_exhausted: !windowExpired() && row.requestCount >= 5 ? 1 : 0,
      }]];
    }
    if (sql.includes('password_change_otp_hash = ?')) {
      if (row.lastSent && Date.now() - row.lastSent < 60 * 1000) return [{ affectedRows: 0 }];
      if (!windowExpired() && row.requestCount >= 5) return [{ affectedRows: 0 }];
      row.otpHash = params[0];
      row.expiresAt = Date.now() + 5 * 60 * 1000;
      row.attempts = 0;
      row.lockedUntil = 0;
      row.lastSent = Date.now();
      row.authHash = null;
      row.authExpiresAt = 0;
      if (windowExpired()) {
        row.requestCount = 1;
        row.requestWindowStart = Date.now();
      } else {
        row.requestCount += 1;
      }
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('password_change_otp_hash = NULL')) {
      row.otpHash = null;
      row.expiresAt = 0;
      row.lastSent = 0;
      return [{ affectedRows: 1 }];
    }
    return [{ affectedRows: 1 }];
  },
  async getConnection() { return connection; },
};

const fakeAuth = {
  validEmail: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
  invalidPasswordReason: (value) => (
    value.length >= 8 && /[A-Z]/.test(value) && /[a-z]/.test(value) && /[0-9]/.test(value)
      ? null
      : 'Password does not meet the requirements.'
  ),
  createToken: () => ({ raw: 'a'.repeat(64), hash: hmac('a'.repeat(64)) }),
  sanitizeUser: (user) => user,
  requireSession: (req, _res, next) => {
    req.user = { id: userId, email: EMAIL, password_hash: row.passwordHash };
    req.sessionID = activeSessionId;
    next();
  },
  verifyAccountPassword: async (_user, value) => (
    value === CURRENT_PASSWORD
      ? { ok: true }
      : { ok: false, status: 401, error: 'Current password is incorrect.' }
  ),
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../middleware/auth') return fakeAuth;
  if (request === '../utils/mailer') {
    return {
      sendEmailChangeVerification: async () => ({ sent: true }),
      sendPasswordChangeOtp: async ({ to, code }) => {
        if (mailFails) return { sent: false, reason: 'send_failed' };
        mailedCodes.push({ to, code });
        return { sent: true };
      },
    };
  }
  if (request === '../utils/sessionStore') {
    return {
      destroyUserSessions: async (_id, options) => {
        revoked.push(options);
        return 2;
      },
<<<<<<< HEAD
=======
      hasActiveSession: async () => false,
      setUserCurrentSession: async () => {},
      clearUserCurrentSession: async () => {},
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
    };
  }
  if (request === '../utils/auditLogger') {
    return { logSystemEvent: async () => {} };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const accountRoutes = require('../routes/accountRoutes');
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use('/api/account', accountRoutes);

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function reset() {
  row = freshRow();
  mailedCodes = [];
  revoked = [];
  mailFails = false;
  activeSessionId = 'session-A';
  userId += 1;
}

async function post(path, body) {
  const response = await fetch(`${baseUrl}/api/account${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

const requestOtp = () => post('/request-password-otp', { currentPassword: CURRENT_PASSWORD });
const verify = (otp) => post('/verify-password-otp', { otp });
const change = (authToken) => post('/change-password', {
  currentPassword: CURRENT_PASSWORD,
  newPassword: NEW_PASSWORD,
  ...(authToken ? { authToken } : {}),
});

// Issue a code, verify it and return the single-use token the UI would hold.
async function completeFlow() {
  await requestOtp();
  const verified = await verify(mailedCodes[0].code);
  assert.equal(verified.status, 200);
  return verified.data.authToken;
}

test.beforeEach(() => reset());

test('correct OTP within the 5-minute window verifies and changes the password once', async () => {
  const issued = await requestOtp();
  assert.equal(issued.status, 200);
  assert.equal(issued.data.expiresInMinutes, 5);
  assert.equal(row.expiresAt - Date.now() > 4 * 60 * 1000, true);
  const code = mailedCodes[0].code;
  assert.equal(row.otpHash, otpHash(code));

  const token = await completeFlow();
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(row.authHash, authHash(token, 'session-A'));
  assert.equal(row.otpHash, null, 'verification consumes the code immediately');

  const result = await change(token);
  assert.equal(result.status, 200);
  assert.notEqual(row.passwordHash, 'old-bcrypt-hash');
  assert.equal(row.authHash, null, 'the token is single-use');
  assert.equal(revoked.length, 1);
  assert.deepEqual(revoked[0], { exceptSessionId: 'session-A' });
});

test('incorrect OTP is rejected without writing anything', async () => {
  await requestOtp();
  const wrong = await verify('000000');
  assert.equal(wrong.status, 400);
  assert.match(wrong.data.error, /Incorrect verification code/);
  assert.equal(row.attempts, 1);
  assert.equal(row.passwordHash, 'old-bcrypt-hash');
  assert.equal(row.authHash, null);
});

test('expired OTP is rejected even when the digits are correct', async () => {
  await requestOtp();
  row.expiresAt = Date.now() - 1000;
  const result = await verify(mailedCodes[0].code);
  assert.equal(result.status, 400);
  assert.match(result.data.error, /expired/);
  assert.equal(row.authHash, null);
  assert.equal(row.passwordHash, 'old-bcrypt-hash');
});

test('reusing an already verified OTP and replaying verification both fail', async () => {
  const token = await completeFlow();
  const replay = await verify(mailedCodes[0].code);
  assert.equal(replay.status, 400);
  assert.match(replay.data.error, /Request a verification code first/);

  const reused = await change(token);
  assert.equal(reused.status, 200);
  const secondChange = await change(token);
  assert.equal(secondChange.status, 400);
  assert.match(secondChange.data.error, /Verification expired/);
});

test('requesting another OTP before the 60-second cooldown is refused', async () => {
  const first = await requestOtp();
  assert.equal(first.status, 200);
  const early = await requestOtp();
  assert.equal(early.status, 429);
  assert.match(early.data.error, /just sent/);
  assert.equal(mailedCodes.length, 1);
  assert.equal(row.otpHash, otpHash(mailedCodes[0].code), 'old code stays valid');
});

test('only five OTP requests per account per hour are allowed', async () => {
  for (let i = 0; i < 5; i += 1) {
    if (i > 0) row.lastSent = 0; // simulate the cooldown elapsing
    const result = await requestOtp();
    assert.equal(result.status, 200);
  }
  assert.equal(row.requestCount, 5);
  row.lastSent = 0;
  const sixth = await requestOtp();
  assert.equal(sixth.status, 429);
  assert.match(sixth.data.error, /Too many verification codes requested/);
  assert.equal(mailedCodes.length, 5);
});

test('five wrong codes lock verification temporarily, even for the correct code', async () => {
  await requestOtp();
  for (let i = 0; i < 5; i += 1) {
    const result = await verify('000000');
    assert.equal(result.status, i === 4 ? 429 : 400);
  }
  assert.equal(row.attempts, 5);
  assert.equal(row.lockedUntil > Date.now(), true);
  const correct = await verify(mailedCodes[0].code);
  assert.equal(correct.status, 429);
  assert.match(correct.data.error, /Too many incorrect codes/);
  assert.equal(row.authHash, null);
  assert.equal(row.passwordHash, 'old-bcrypt-hash');
});

test('an old code stops working after a new one is issued', async () => {
  await requestOtp();
  const oldCode = mailedCodes[0].code;
  row.lastSent = 0;
  await requestOtp();
  const freshCode = mailedCodes[1].code;
  assert.notEqual(oldCode, freshCode);

  const stale = await verify(oldCode);
  assert.equal(stale.status, 400);
  assert.match(stale.data.error, /Incorrect verification code/);
  const fresh = await verify(freshCode);
  assert.equal(fresh.status, 200);
});

test('password change without a successful verification token is refused', async () => {
  const direct = await change();
  assert.equal(direct.status, 400);
  assert.match(direct.data.error, /Verify the code sent to your email first/);
  assert.equal(row.passwordHash, 'old-bcrypt-hash');

  await requestOtp();
  const withCodeButNoToken = await post('/change-password', {
    currentPassword: CURRENT_PASSWORD,
    newPassword: NEW_PASSWORD,
    otp: mailedCodes[0].code,
  });
  assert.equal(withCodeButNoToken.status, 400);
  assert.equal(row.passwordHash, 'old-bcrypt-hash');
});

test('an expired authorization token cannot change the password', async () => {
  const token = await completeFlow();
  row.authExpiresAt = Date.now() - 1000;
  const expired = await change(token);
  assert.equal(expired.status, 400);
  assert.match(expired.data.error, /Verification expired/);
  assert.equal(row.passwordHash, 'old-bcrypt-hash');
});

test('a token issued in one browser session cannot be used from another', async () => {
  const token = await completeFlow();
  activeSessionId = 'session-B';
  const otherSession = await change(token);
  assert.equal(otherSession.status, 400);
  assert.match(otherSession.data.error, /Verification expired/);
  assert.equal(row.passwordHash, 'old-bcrypt-hash');
});

test('the per-user cooldown and budget are shared across browser sessions', async () => {
  const first = await requestOtp();
  assert.equal(first.status, 200);
  activeSessionId = 'session-B';
  const second = await requestOtp();
  assert.equal(second.status, 429);
  assert.match(second.data.error, /just sent/);
  assert.equal(mailedCodes.length, 1);
});

test('the OTP is HMAC-protected, not a bare sha256 of six digits', async () => {
  await requestOtp();
  const code = mailedCodes[0].code;
  assert.equal(row.otpHash, otpHash(code));
  assert.notEqual(row.otpHash, crypto.createHash('sha256').update(code).digest('hex'));
});

test('an unverified email never receives a code', async () => {
  row.emailVerified = 0;
  const result = await requestOtp();
  assert.equal(result.status, 403);
  assert.equal(mailedCodes.length, 0);
});

test('a mail failure leaves no usable code behind', async () => {
  mailFails = true;
  const failed = await requestOtp();
  assert.equal(failed.status, 503);
  assert.equal(row.otpHash, null);
  assert.equal(row.expiresAt, 0);
  assert.equal(row.lastSent, 0);
  const verifyAttempt = await verify('123456');
  assert.equal(verifyAttempt.status, 400);
  assert.match(verifyAttempt.data.error, /Request a verification code first/);
});
