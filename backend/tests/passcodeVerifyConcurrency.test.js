// Verify's lockout counter must survive concurrent guesses.
//
// The old failure path wrote an ABSOLUTE count computed from the row it had
// read before the bcrypt compare:
//
//     attempts = row.failed_attempts + 1;  UPDATE users SET failed_attempts = attempts
//
// Two guesses in flight read the same row, both write N+1, and one attempt
// disappears — an attacker can outrun the 20-attempt lockout by racing
// requests. The route now uses the atomic recordFailedAttempt() statement
// (increment + threshold in one UPDATE).
//
// This test forces the interleaving with a read barrier: both requests read
// their snapshot before either request writes. With absolute writes the final
// count would be start+1; with the atomic statement it must be start+2.
//
// Run with:  node tests/passcodeVerifyConcurrency.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');
const express = require('express');

const PASSCODE = 'CurrentPass1';
const MAX = 20;

let row;
let updateCount = 0;
let incrementSql = '';
let barrier = null;

function freshRow(overrides = {}) {
  return {
    security_passcode_hash: bcrypt.hashSync(PASSCODE, 4),
    security_passcode_updated_at: null,
    security_passcode_failed_attempts: 0,
    security_passcode_locked_until: null,
    automatic_lock_enabled: 1,
    automatic_lock_minutes: 5,
    ...overrides,
  };
}

function enableBarrier() {
  let release;
  barrier = { readCount: 0, promise: new Promise((resolve) => { release = resolve; }), release };
}

const fakePool = {
  async execute(sql, params = []) {
    if (sql.includes('SELECT security_passcode_hash')) {
      const snapshot = { ...row };
      if (barrier) {
        barrier.readCount += 1;
        if (barrier.readCount >= 2) barrier.release();
        await barrier.promise; // both requests hold a pre-write snapshot
      }
      return [[snapshot]];
    }

    if (sql.includes('security_passcode_failed_attempts = security_passcode_failed_attempts + 1')) {
      incrementSql = sql;
      updateCount += 1;
      row.security_passcode_failed_attempts += 1;
      if (row.security_passcode_failed_attempts >= MAX) {
        row.security_passcode_locked_until = new Date(Date.now() + 15 * 60 * 1000);
      }
      return [{ affectedRows: 1 }];
    }

    if (sql.includes('SELECT security_passcode_failed_attempts')) {
      return [[{
        security_passcode_failed_attempts: row.security_passcode_failed_attempts,
        security_passcode_locked_until: row.security_passcode_locked_until,
      }]];
    }

    if (sql.includes('security_passcode_failed_attempts = 0')) {
      row.security_passcode_failed_attempts = 0;
      row.security_passcode_locked_until = null;
      updateCount += 1;
      return [{ affectedRows: 1 }];
    }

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
  updateCount = 0;
  incrementSql = '';
  barrier = null;
}

async function verify(passcode) {
  const response = await fetch(`${baseUrl}/api/account/security-passcode/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  return { status: response.status, data: await response.json() };
}

test('two concurrent wrong guesses both count (no lost update)', async () => {
  reset({ security_passcode_failed_attempts: 4 });
  enableBarrier();

  const [first, second] = await Promise.all([verify('WrongPass1'), verify('WrongPass2')]);

  barrier = null;
  assert.equal(first.status, 401);
  assert.equal(second.status, 401);
  assert.equal(row.security_passcode_failed_attempts, 6, 'both increments must persist');
  assert.equal(updateCount, 2);
  assert.match(incrementSql, /security_passcode_failed_attempts \+ 1/);
});

test('the wrong attempt that reaches 20 locks the account with a server lockout', async () => {
  reset({ security_passcode_failed_attempts: MAX - 1 });

  const { status, data } = await verify('WrongPass1');

  assert.equal(status, 423);
  assert.ok(data.remainingSeconds > 0);
  assert.ok(data.lockedUntil);
  assert.equal(row.security_passcode_failed_attempts, MAX);
});

test('a locked account is rejected before comparing and never counted', async () => {
  reset({
    security_passcode_failed_attempts: MAX,
    security_passcode_locked_until: new Date(Date.now() + 10 * 60 * 1000),
  });

  const { status } = await verify(PASSCODE);

  assert.equal(status, 423);
  assert.equal(updateCount, 0);
  assert.equal(row.security_passcode_failed_attempts, MAX);
});

test('a correct passcode still authorises and resets the counter', async () => {
  reset({ security_passcode_failed_attempts: 5 });

  const { status, data } = await verify(PASSCODE);

  assert.equal(status, 200);
  assert.equal(data.valid, true);
  assert.equal(row.security_passcode_failed_attempts, 0);
  assert.equal(row.security_passcode_locked_until, null);
});
