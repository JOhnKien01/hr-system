// POST /api/account/security-passcode/reset — recovering a forgotten passcode.
//
// The signed-in user proves identity with the ACCOUNT PASSWORD and replaces the
// passcode; no email link is involved. Recovery must work while the passcode
// lockout is active (that is one of its purposes), must not change the account
// password, and must not accept a passcode equal to that password.
//
// The real router runs inside a real Express app; only the pool and session
// guard are stubbed (no database, no files).
//
// Run with:  node tests/passcodeReset.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');
const express = require('express');

const ACCOUNT_PASSWORD = 'AccountPass1';
const OLD_PASSCODE = 'OldPasscode1';
const NEW_PASSCODE = 'BrandNew2';

let row;
let currentUserId = 1;

function freshRow(overrides = {}) {
  return {
    security_passcode_hash: bcrypt.hashSync(OLD_PASSCODE, 4),
    security_passcode_updated_at: null,
    security_passcode_failed_attempts: 0,
    security_passcode_locked_until: null,
    automatic_lock_enabled: 1,
    automatic_lock_minutes: 5,
    password_hash: bcrypt.hashSync(ACCOUNT_PASSWORD, 4),
    ...overrides,
  };
}

const fakePool = {
  async execute(sql, params = []) {
    if (sql.includes('SELECT security_passcode_hash')) return [[{ ...row }]];
    if (sql.includes('security_passcode_hash = ?')) {
      row.security_passcode_hash = params[0];
      row.security_passcode_failed_attempts = 0;
      row.security_passcode_locked_until = null;
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('SELECT email FROM users')) return [[{ email: 'user@example.test' }]];
    return [{ affectedRows: 1 }];
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../middleware/auth') {
    return {
      requireSession: (req, res, next) => {
        req.user = { id: currentUserId };
        next();
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const securityPasscodeRoutes = require('../routes/securityPasscodeRoutes');
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use('/api/account', securityPasscodeRoutes);

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

let nextUserId = 1;
function reset(overrides) {
  row = freshRow(overrides);
  // A fresh user per test keeps the per-user reset limiter out of the way.
  currentUserId = nextUserId;
  nextUserId += 1;
}

async function recover({ password = ACCOUNT_PASSWORD, newPasscode = NEW_PASSCODE } = {}) {
  const body = {};
  if (password !== undefined) body.password = password;
  if (newPasscode !== undefined) body.newPasscode = newPasscode;

  const response = await fetch(`${baseUrl}/api/account/security-passcode/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

test('the account password resets the passcode and clears the lockout', async () => {
  reset({
    security_passcode_failed_attempts: 20,
    security_passcode_locked_until: new Date(Date.now() + 10 * 60 * 1000),
  });

  const { status, data } = await recover();

  assert.equal(status, 200);
  assert.match(data.message, /reset/i);
  assert.equal(await bcrypt.compare(NEW_PASSCODE, row.security_passcode_hash), true);
  assert.equal(row.security_passcode_failed_attempts, 0);
  assert.equal(row.security_passcode_locked_until, null);
});

test('the account password itself is never changed', async () => {
  reset();
  const before = row.password_hash;

  const { status } = await recover();

  assert.equal(status, 200);
  assert.equal(row.password_hash, before);
  assert.equal(await bcrypt.compare(ACCOUNT_PASSWORD, row.password_hash), true);
});

test('a wrong account password is refused and leaves the passcode alone', async () => {
  reset();
  const before = row.security_passcode_hash;

  const { status, data } = await recover({ password: 'WrongPass1' });

  assert.equal(status, 401);
  assert.equal(data.field, 'password');
  assert.match(data.error, /incorrect account password/i);
  assert.equal(row.security_passcode_hash, before);
});

test('a missing account password is refused', async () => {
  reset();
  const { status, data } = await recover({ password: null });

  assert.equal(status, 400);
  assert.equal(data.field, 'password');
});

test('the new passcode must satisfy the passcode policy', async () => {
  reset();
  const before = row.security_passcode_hash;

  const { status, data } = await recover({ newPasscode: 'short' });

  assert.equal(status, 400);
  assert.equal(data.field, 'new');
  assert.equal(row.security_passcode_hash, before);
});

test('the passcode may not be the account password', async () => {
  reset();
  const before = row.security_passcode_hash;

  const { status, data } = await recover({ newPasscode: ACCOUNT_PASSWORD });

  assert.equal(status, 400);
  assert.equal(data.field, 'new');
  assert.match(data.error, /different from your account password/i);
  assert.equal(row.security_passcode_hash, before);
});
