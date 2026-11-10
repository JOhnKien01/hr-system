// The change-passcode endpoint honours the passcode lockout.
//
// PUT /api/account/security-passcode bcrypt-compares the CURRENT passcode, so
// before 2026-11 it was an unthrottled guessing surface that ignored
// security_passcode_locked_until: a locked-out attacker could keep trying at
// 10 requests / 15 minutes. It now shares /verify's DB-backed lockout and its
// atomic failure counter.
//
// The real router runs inside a real Express app; only the pool and session
// guard are stubbed (no database, no files).
//
// Run with:  node tests/passcodeChangeLockout.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');
const express = require('express');

const CURRENT = 'CurrentPass1';
const NEW = 'BrandNew2';
const MAX = 20;

let row;
let updateCalls = [];

function freshRow(overrides = {}) {
  return {
    security_passcode_hash: bcrypt.hashSync(CURRENT, 4),
    security_passcode_updated_at: null,
    security_passcode_failed_attempts: 0,
    security_passcode_locked_until: null,
    automatic_lock_enabled: 1,
    automatic_lock_minutes: 5,
    ...overrides,
  };
}

const fakePool = {
  async execute(sql, params = []) {
    if (sql.includes('SELECT security_passcode_hash')) return [[{ ...row }]];

    if (sql.includes('security_passcode_failed_attempts = security_passcode_failed_attempts + 1')) {
      row.security_passcode_failed_attempts += 1;
      if (row.security_passcode_failed_attempts >= MAX) {
        row.security_passcode_locked_until = new Date(Date.now() + 15 * 60 * 1000);
      }
      updateCalls.push('increment');
      return [{ affectedRows: 1 }];
    }

    if (sql.includes('SELECT security_passcode_failed_attempts, security_passcode_locked_until')) {
      return [[{
        security_passcode_failed_attempts: row.security_passcode_failed_attempts,
        security_passcode_locked_until: row.security_passcode_locked_until,
      }]];
    }

    if (sql.includes('security_passcode_hash = ?')) {
      row.security_passcode_hash = params[0];
      row.security_passcode_failed_attempts = 0;
      row.security_passcode_locked_until = null;
      updateCalls.push('changed');
      return [{ affectedRows: 1 }];
    }

    if (sql.includes('security_passcode_failed_attempts = 0')) {
      row.security_passcode_failed_attempts = 0;
      row.security_passcode_locked_until = null;
      updateCalls.push('reset');
      return [{ affectedRows: 1 }];
    }

    updateCalls.push('other');
    return [{ affectedRows: 1 }];
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../middleware/auth') {
    return { requireSession: (req, res, next) => { req.user = { id: 7 }; next(); } };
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
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function reset(overrides) {
  row = freshRow(overrides);
  updateCalls = [];
}

async function changePasscode(currentPasscode, newPasscode = NEW) {
  const response = await fetch(`${baseUrl}/api/account/security-passcode`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPasscode, newPasscode }),
  });
  return { status: response.status, data: await response.json() };
}

test('a locked account is rejected before any comparison and is not counted again', async () => {
  reset({
    security_passcode_failed_attempts: MAX,
    security_passcode_locked_until: new Date(Date.now() + 10 * 60 * 1000),
  });

  const { status, data } = await changePasscode(CURRENT);

  assert.equal(status, 423);
  assert.ok(data.remainingSeconds > 0);
  assert.ok(data.lockedUntil);
  assert.equal(row.security_passcode_failed_attempts, MAX, 'locked request must not add an attempt');
  assert.equal(row.security_passcode_locked_until !== null, true);
  assert.deepEqual(updateCalls, [], 'no UPDATE may run while locked');
});

test('a wrong current passcode below the threshold is counted', async () => {
  reset({ security_passcode_failed_attempts: 3 });

  const { status, data } = await changePasscode('WrongPass1');

  assert.equal(status, 401);
  assert.equal(data.field, 'current');
  assert.equal(row.security_passcode_failed_attempts, 4);
  assert.equal(row.security_passcode_locked_until, null);
});

test('the 20th wrong current passcode locks the account', async () => {
  reset({ security_passcode_failed_attempts: MAX - 1 });

  const { status, data } = await changePasscode('WrongPass1');

  assert.equal(status, 423);
  assert.ok(data.remainingSeconds > 0);
  assert.equal(row.security_passcode_failed_attempts, MAX);
  assert.ok(row.security_passcode_locked_until instanceof Date);
});

test('an expired lockout is cleared and the attempt starts from zero', async () => {
  reset({
    security_passcode_failed_attempts: MAX,
    security_passcode_locked_until: new Date(Date.now() - 60 * 1000),
  });

  const { status } = await changePasscode(CURRENT);

  assert.equal(status, 200);
  assert.equal(row.security_passcode_failed_attempts, 0);
  assert.equal(row.security_passcode_locked_until, null);
  assert.equal(await bcrypt.compare(NEW, row.security_passcode_hash), true);
});

test('a correct current passcode changes the hash and clears the counter', async () => {
  reset({ security_passcode_failed_attempts: 5 });

  const { status } = await changePasscode(CURRENT);

  assert.equal(status, 200);
  assert.equal(await bcrypt.compare(NEW, row.security_passcode_hash), true);
  assert.equal(row.security_passcode_failed_attempts, 0);
  assert.equal(updateCalls.includes('changed'), true);
});

test('an invalid new passcode is refused without changing the hash', async () => {
  reset();
  const before = row.security_passcode_hash;

  const { status, data } = await changePasscode(CURRENT, 'short');

  assert.equal(status, 400);
  assert.equal(data.field, 'new');
  assert.equal(row.security_passcode_hash, before);
});
