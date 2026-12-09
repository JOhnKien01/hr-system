// Verify's lockout counter must survive concurrent guesses.
//
// The failure path uses one conditional UPDATE (recordFailedAttempt): parallel
// requests must each add an attempt and the account must lock on the fifth,
// not be outrun by a lost update.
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

const { makeFakePasscodeDb } = require('./helpers/fakePasscodeDb');

const PASSCODE = 'CurrentPass1';
const MAX = 5;

let db;
let barrier = null;

function freshDb(overrides = {}) {
  return makeFakePasscodeDb({
    hash: bcrypt.hashSync(PASSCODE, 4),
    ...overrides,
  });
}

function enableBarrier() {
  let release;
  barrier = { readCount: 0, promise: new Promise((resolve) => { release = resolve; }), release };
}

const fakePool = {
  async execute(sql, params = []) {
    if (barrier && sql.includes('SELECT security_passcode_hash')) {
      barrier.readCount += 1;
      if (barrier.readCount >= 2) barrier.release();
      await barrier.promise; // both requests hold a pre-write snapshot
    }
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

function reset(overrides) {
  db = freshDb(overrides);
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
  reset({ attempts: 3 });
  enableBarrier();

  const [first, second] = await Promise.all([verify('WrongPass1'), verify('WrongPass2')]);

  barrier = null;
  assert.deepEqual([first.status, second.status].sort(), [401, 423], 'the second guess is the one that locks');
  assert.equal(db.row().security_passcode_failed_attempts, 5, 'both increments must persist');
  assert.ok(db.row().security_passcode_locked_until, 'the fifth must lock the account');
});

test('the fifth wrong attempt locks the account for 30 seconds', async () => {
  reset({ attempts: MAX - 1 });

  const { status, data } = await verify('WrongPass1');

  assert.equal(status, 423);
  assert.ok(data.remainingSeconds > 0 && data.remainingSeconds <= 30);
  assert.ok(data.lockedUntil);
  assert.equal(data.lockLevel, 1);
  assert.equal(data.lockoutDurationSeconds, 30);
  assert.equal(db.row().security_passcode_failed_attempts, MAX);
});

test('a locked account is rejected before comparing and never counted', async () => {
  const lockedUntil = new Date(Date.now() + 30 * 1000);
  reset({ attempts: MAX, lockedUntil, lockLevel: 1, lastDuration: 30 });
  const before = db.calls.length;

  const { status, data } = await verify(PASSCODE);

  assert.equal(status, 423);
  assert.equal(db.row().security_passcode_failed_attempts, MAX);
  assert.equal(
    db.calls.slice(before).some((call) => call.sql.includes('JOIN (SELECT')),
    false,
    'no failure UPDATE may run while locked',
  );
  assert.match(data.error, /Too many incorrect Security Passcode attempts/i);
});

test('a correct passcode still authorises and resets the counter and escalation level', async () => {
  reset({ attempts: 5, lockedUntil: new Date(Date.now() - 1000), lockLevel: 2, lastDuration: 60 });

  const { status, data } = await verify(PASSCODE);

  assert.equal(status, 200);
  assert.equal(data.valid, true);
  assert.equal(db.row().security_passcode_failed_attempts, 0);
  assert.equal(db.row().security_passcode_locked_until, null);
  assert.equal(db.row().security_passcode_lock_level, 0);
  assert.equal(db.row().security_passcode_last_lock_duration_seconds, null);
});
