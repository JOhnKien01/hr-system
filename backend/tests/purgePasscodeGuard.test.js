// Destructive-action passcode guard: the Trash Bin purge endpoints re-verify
// the signed-in user's Security Passcode on the server.
//
// These tests use a stub database (no real connection) and a real bcrypt hash,
// so they cover the enforcement — not just the shape — of the guard:
//   missing passcode → 400, no passcode registered → 409,
//   wrong passcode → 401 and one counted increment,
//   the fifth wrong attempt → 423 with the server lockout,
//   an already-locked account → 423 without another comparison,
//   correct passcode → ok and a full counter/level reset.
//
// Run with:  node tests/purgePasscodeGuard.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

const { makeFakePasscodeDb } = require('./helpers/fakePasscodeDb');

const PASSCODE = 'Secret123';
let db;

// The guard writes audit rows through the shared pool even when a fake db is
// injected for the user row; stub the module so no real MySQL connection opens.
const fakePool = {
  async execute(sql, params = []) {
    return db.execute(sql, params);
  },
  async query() {
    return [{ affectedRows: 1 }];
  },
};
const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  return originalLoad.call(this, request, parent, isMain);
};
const { verifySessionPasscode } = require('../utils/passcodeGuard');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { MAX_FAILED_ATTEMPTS } = require('../utils/passcodeLockout');
Module._load = originalLoad;

test('missing passcode is rejected before touching the database', async () => {
  db = makeFakePasscodeDb();
  const result = await verifySessionPasscode(7, '', db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.match(result.error, /Enter your application lock passcode/i);
  assert.equal(db.calls.length, 0);
});

test('an account without a registered passcode cannot purge', async () => {
  db = makeFakePasscodeDb({ hash: null });
  const result = await verifySessionPasscode(7, PASSCODE, db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.match(result.error, /No Security Passcode is registered/i);
});

test('a wrong passcode is rejected and counted once in SQL', async () => {
  db = makeFakePasscodeDb({ attempts: 3 });
  const result = await verifySessionPasscode(7, 'Wrong123', db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.equal(result.remainingAttempts, 1);
  assert.match(result.error, /Incorrect application lock passcode/i);

  const increment = db.calls.find((call) => call.sql.includes('JOIN (SELECT'));
  assert.ok(increment, 'the attempt must be counted in SQL, not computed in JS');
  assert.equal(increment.params[1], MAX_FAILED_ATTEMPTS);
  assert.equal(db.row().security_passcode_failed_attempts, 4);
});

test('the attempt that reaches the threshold returns the server lockout', async () => {
  db = makeFakePasscodeDb({ attempts: MAX_FAILED_ATTEMPTS - 1 });
  const result = await verifySessionPasscode(7, 'Wrong123', db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 423);
  assert.ok(result.lockedUntil, 'the lockout expiration must be returned');
  assert.ok(result.remainingSeconds > 0);
  assert.equal(result.lockLevel, 1);
  assert.equal(result.lockoutDurationSeconds, 30);
  assert.match(result.error, /Too many incorrect Security Passcode attempts/i);
});

test('a locked account is rejected before the passcode is compared', async () => {
  db = makeFakePasscodeDb({ lockedUntil: new Date(Date.now() + 30 * 1000) });
  const result = await verifySessionPasscode(7, PASSCODE, db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 423);
  assert.ok(result.remainingSeconds > 0);
  // One SELECT and nothing else: no comparison, no new attempt, no extension.
  assert.equal(db.calls.length, 1);
});

test('the correct passcode authorises the action and resets the counter and level', async () => {
  db = makeFakePasscodeDb({ attempts: 2, lockLevel: 3, lastDuration: 300 });
  const result = await verifySessionPasscode(7, PASSCODE, db);

  assert.deepEqual(result, { ok: true });
  assert.equal(db.row().security_passcode_failed_attempts, 0);
  assert.equal(db.row().security_passcode_locked_until, null);
  assert.equal(db.row().security_passcode_lock_level, 0);
  assert.equal(db.row().security_passcode_last_lock_duration_seconds, null);
});

test('the route guard answers 400 instead of deleting when the passcode is absent', async () => {
  const req = { user: { id: 7 }, body: {} };
  let statusCode = null;
  let body = null;
  let nextCalled = false;
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };

  await requirePasscodeForDestructiveAction(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(statusCode, 400);
  assert.match(body.error, /Enter your application lock passcode/i);
});
