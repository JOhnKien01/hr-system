// The change-passcode endpoint honours the progressive passcode lockout.
//
// PUT /api/account/security-passcode bcrypt-compares the CURRENT passcode, so
// it is another guessing surface: it shares /verify's DB-backed counter and
// lockout, and a successful change clears the escalation history.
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

const { makeFakePasscodeDb } = require('./helpers/fakePasscodeDb');

const CURRENT = 'CurrentPass1';
const NEW = 'BrandNew2';
const MAX = 5;

let db;

const fakePool = {
  async execute(sql, params = []) {
    return db.execute(sql, params);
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

function reset(overrides = {}) {
  db = makeFakePasscodeDb({ hash: bcrypt.hashSync(CURRENT, 4), ...overrides });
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
    attempts: MAX,
    lockedUntil: new Date(Date.now() + 30 * 1000),
    lockLevel: 1,
    lastDuration: 30,
  });
  const before = db.calls.length;

  const { status, data } = await changePasscode(CURRENT);

  assert.equal(status, 423);
  assert.ok(data.remainingSeconds > 0);
  assert.ok(data.lockedUntil);
  assert.equal(db.row().security_passcode_failed_attempts, MAX, 'locked request must not add an attempt');
  assert.equal(
    db.calls.slice(before).some((call) => call.sql.includes('JOIN (SELECT')),
    false,
    'no UPDATE may run while locked',
  );
});

test('a wrong current passcode below the threshold is counted', async () => {
  reset({ attempts: 3 });

  const { status, data } = await changePasscode('WrongPass1');

  assert.equal(status, 401);
  assert.equal(data.field, 'current');
  assert.equal(data.remainingAttempts, 1);
  assert.equal(db.row().security_passcode_failed_attempts, 4);
  assert.equal(db.row().security_passcode_locked_until, null);
});

test('the fifth wrong current passcode locks the account for 30 seconds', async () => {
  reset({ attempts: MAX - 1 });

  const { status, data } = await changePasscode('WrongPass1');

  assert.equal(status, 423);
  assert.ok(data.remainingSeconds > 0);
  assert.equal(data.lockLevel, 1);
  assert.equal(data.lockoutDurationSeconds, 30);
  assert.equal(db.row().security_passcode_failed_attempts, MAX);
  assert.ok(db.row().security_passcode_locked_until instanceof Date);
});

test('an expired lockout can be changed successfully and clears all state', async () => {
  reset({
    attempts: MAX,
    lockedUntil: new Date(Date.now() - 60 * 1000),
    lockLevel: 2,
    lastDuration: 60,
  });

  const { status } = await changePasscode(CURRENT);

  assert.equal(status, 200);
  assert.equal(db.row().security_passcode_failed_attempts, 0);
  assert.equal(db.row().security_passcode_locked_until, null);
  assert.equal(db.row().security_passcode_lock_level, 0, 'successful change clears the escalation level');
  assert.equal(await bcrypt.compare(NEW, db.row().security_passcode_hash), true);
});

test('a correct current passcode changes the hash and clears the counter', async () => {
  reset({ attempts: 5, lockLevel: 2, lastDuration: 60 });

  const { status } = await changePasscode(CURRENT);

  assert.equal(status, 200);
  assert.equal(await bcrypt.compare(NEW, db.row().security_passcode_hash), true);
  assert.equal(db.row().security_passcode_failed_attempts, 0);
  assert.equal(db.row().security_passcode_lock_level, 0);
  assert.equal(db.row().security_passcode_last_lock_duration_seconds, null);
});

test('an invalid new passcode is refused without changing the hash', async () => {
  reset();
  const before = db.row().security_passcode_hash;

  const { status, data } = await changePasscode(CURRENT, 'short');

  assert.equal(status, 400);
  assert.equal(data.field, 'new');
  assert.equal(db.row().security_passcode_hash, before);
});
