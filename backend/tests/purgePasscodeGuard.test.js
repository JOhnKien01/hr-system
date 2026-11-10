// Destructive-action passcode guard: the Trash Bin purge endpoints re-verify
// the signed-in user's Security Passcode on the server.
//
// These tests use a stub database (no real connection) and a real bcrypt hash,
// so they cover the enforcement — not just the shape — of the guard:
//   missing passcode → 400, no passcode registered → 409,
//   wrong passcode → 401 and one atomic increment,
//   the 20th wrong attempt → 423 with the server lockout,
//   an already-locked account → 423 without another comparison,
//   correct passcode → ok and a counter reset.
//
// Run with:  node tests/purgePasscodeGuard.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcryptjs');

const { verifySessionPasscode } = require('../utils/passcodeGuard');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { MAX_FAILED_ATTEMPTS, LOCKOUT_MINUTES } = require('../utils/passcodeLockout');

const PASSCODE = 'Secret123';
const HASH = bcrypt.hashSync(PASSCODE, 4);

// Minimal stand-in for the mysql2 pool/connection `execute()` contract.
// `lockOnIncrement` simulates the SQL threshold tipping into a lockout.
function fakeDb({ hash = HASH, attempts = 0, lockedUntil = null, lockOnIncrement = false } = {}) {
  let row = {
    security_passcode_hash: hash,
    security_passcode_failed_attempts: attempts,
    security_passcode_locked_until: lockedUntil,
  };
  const calls = [];

  return {
    calls,
    row: () => row,
    async execute(sql, params = []) {
      calls.push({ sql, params });

      if (sql.includes('SELECT security_passcode_hash')) {
        return [[{ ...row }]];
      }
      if (sql.includes('security_passcode_failed_attempts = security_passcode_failed_attempts + 1')) {
        row = {
          ...row,
          security_passcode_failed_attempts: row.security_passcode_failed_attempts + 1,
          security_passcode_locked_until: lockOnIncrement
            ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
            : row.security_passcode_locked_until,
        };
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('SELECT security_passcode_failed_attempts')) {
        return [[{ ...row }]];
      }
      if (sql.includes('security_passcode_failed_attempts = 0')) {
        row = { ...row, security_passcode_failed_attempts: 0, security_passcode_locked_until: null };
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 1 }];
    },
  };
}

test('missing passcode is rejected before touching the database', async () => {
  const db = fakeDb();
  const result = await verifySessionPasscode(7, '', db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.match(result.error, /Enter your Security Passcode/i);
  assert.equal(db.calls.length, 0);
});

test('an account without a registered passcode cannot purge', async () => {
  const db = fakeDb({ hash: null });
  const result = await verifySessionPasscode(7, PASSCODE, db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.match(result.error, /No Security Passcode is registered/i);
});

test('a wrong passcode is rejected and counted with one atomic increment', async () => {
  const db = fakeDb({ attempts: 3 });
  const result = await verifySessionPasscode(7, 'Wrong123', db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.match(result.error, /Incorrect Security Passcode/i);

  const increment = db.calls.find((call) =>
    call.sql.includes('security_passcode_failed_attempts = security_passcode_failed_attempts + 1')
  );
  assert.ok(increment, 'the attempt must be counted in SQL, not computed in JS');
  assert.deepEqual(increment.params, [MAX_FAILED_ATTEMPTS, LOCKOUT_MINUTES, 7]);
  assert.equal(db.row().security_passcode_failed_attempts, 4);
});

test('the attempt that reaches the threshold returns the server lockout', async () => {
  const db = fakeDb({ attempts: MAX_FAILED_ATTEMPTS - 1, lockOnIncrement: true });
  const result = await verifySessionPasscode(7, 'Wrong123', db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 423);
  assert.ok(result.lockedUntil, 'the lockout expiration must be returned');
  assert.ok(result.remainingSeconds > 0);
  assert.match(result.error, /Too many Security Passcode attempts/i);
});

test('a locked account is rejected before the passcode is compared', async () => {
  const db = fakeDb({ lockedUntil: new Date(Date.now() + 10 * 60 * 1000) });
  const result = await verifySessionPasscode(7, PASSCODE, db);

  assert.equal(result.ok, false);
  assert.equal(result.status, 423);
  assert.ok(result.remainingSeconds > 0);
  // One SELECT and nothing else: no comparison, no new attempt, no extension.
  assert.equal(db.calls.length, 1);
});

test('the correct passcode authorises the action and resets the counter', async () => {
  const db = fakeDb({ attempts: 2 });
  const result = await verifySessionPasscode(7, PASSCODE, db);

  assert.deepEqual(result, { ok: true });
  assert.equal(db.row().security_passcode_failed_attempts, 0);
  assert.equal(db.row().security_passcode_locked_until, null);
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
  assert.match(body.error, /Enter your Security Passcode/i);
});
