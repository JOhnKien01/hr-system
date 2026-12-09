// PIN and Alphanumeric must be the SAME authentication path: one progressive
// lockout, one counter, one rate limiter. This suite runs the identical ten
// scenarios against both passcode types and asserts identical outcomes.
//
// Run with:  node tests/passcodeTypeParity.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const express = require('express');

const { makeFakePasscodeDb } = require('./helpers/fakePasscodeDb');

const TYPES = [
  { name: 'alphanumeric', passcode: 'CurrentPass1', wrong: 'WrongPass1' },
  { name: 'pin', passcode: '123456', wrong: '654321' },
];

let db;
let sessionUser = { id: 1000 };
let nextUserId = 1000;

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
  if (request === '../middleware/auth') {
    return {
      requireSession: (req, res, next) => {
        req.user = { ...sessionUser };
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
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

// A fresh account per scenario keeps the per-user request bucket isolated.
function setup(type, overrides = {}) {
  db = makeFakePasscodeDb({
    hash: bcrypt.hashSync(type.passcode, 4),
    ...overrides,
  });
  db.set({ security_passcode_type: type.name });
  sessionUser = { id: nextUserId += 1, name: 'Parity Tester' };
}

async function verify(type, passcode) {
  const response = await fetch(`${baseUrl}/api/account/security-passcode/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  return { status: response.status, data: await response.json() };
}

async function status() {
  const response = await fetch(`${baseUrl}/api/account/security-passcode`);
  return { status: response.status, data: await response.json() };
}

function expireLockout() {
  db.set({ security_passcode_locked_until: new Date(Date.now() - 1000) });
}

function wrongTimes(type, count) {
  return Array.from({ length: count }, () => verify(type, type.wrong));
}

for (const type of TYPES) {
  test(`${type.name}: 1-4 wrong attempts report 4..1 remaining and never lock`, async () => {
    setup(type);
    const expected = [4, 3, 2, 1];
    for (let i = 0; i < 4; i += 1) {
      const { status: code, data } = await verify(type, type.wrong);
      assert.equal(code, 401, `${type.name} attempt ${i + 1}`);
      assert.equal(data.remainingAttempts, expected[i]);
      assert.equal(data.failedAttempts, i + 1);
      assert.equal(db.row().security_passcode_locked_until, null);
    }
  });

  test(`${type.name}: the fifth wrong attempt starts a 30-second lockout`, async () => {
    setup(type);
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push(await verify(type, type.wrong));
    assert.ok(results.every((r) => r.status === 401));

    const { status: code, data } = await verify(type, type.wrong);
    assert.equal(code, 423);
    assert.equal(data.lockLevel, 1);
    assert.equal(data.lockoutDurationSeconds, 30);
    assert.ok(data.remainingSeconds > 0 && data.remainingSeconds <= 30);
    assert.ok(!Number.isNaN(new Date(data.lockedUntil).getTime()), 'lockout expiry must be authoritative');
    assert.equal(data.failedAttempts, 5);
    assert.equal(data.remainingAttempts, 0);
    assert.equal(db.row().security_passcode_failed_attempts, 5);
  });

  test(`${type.name}: while locked, even the correct passcode is rejected without counting`, async () => {
    setup(type);
    await Promise.all(wrongTimes(type, 5));
    const { status: code, data } = await verify(type, type.passcode);
    assert.equal(code, 423);
    assert.match(data.error, /Too many incorrect Security Passcode attempts/i);
    assert.equal(db.row().security_passcode_failed_attempts, 5);
  });

  test(`${type.name}: refresh during lockout reports the server countdown`, async () => {
    setup(type);
    await Promise.all(wrongTimes(type, 5));
    const lockedUntil = db.row().security_passcode_locked_until;
    const loaded = await status();
    assert.equal(loaded.status, 200);
    assert.equal(loaded.data.lockedUntil, new Date(lockedUntil).toISOString());
    assert.equal(loaded.data.lockLevel, 1);
    assert.ok(loaded.data.remainingSeconds > 0);
  });

  test(`${type.name}: retry after expiry keeps the level; the next lockout is one minute`, async () => {
    setup(type);
    await Promise.all(wrongTimes(type, 5));
    expireLockout();

    const loaded = await status();
    assert.equal(loaded.data.lockedUntil, null);
    assert.equal(loaded.data.lockLevel, 1);
    assert.equal(loaded.data.remainingAttempts, 5);

    await Promise.all(wrongTimes(type, 5));
    assert.equal(db.row().security_passcode_lock_level, 2);
    const second = await verify(type, type.wrong);
    assert.equal(second.status, 423);
    assert.equal(second.data.lockoutDurationSeconds, 60);
  });

  test(`${type.name}: further escalation reaches 5m, 15m and the 30m cap`, async () => {
    const expected = [300, 900, 1800];
    for (let i = 0; i < expected.length; i += 1) {
      const previousLevel = i + 2;
      setup(type, {
        attempts: 4,
        lockLevel: previousLevel,
        lastDuration: [30, 60, 300, 900, 1800][previousLevel - 1],
      });
      const { status: code, data } = await verify(type, type.wrong);
      assert.equal(code, 423);
      assert.equal(data.lockoutDurationSeconds, expected[i]);
      assert.equal(data.lockLevel, Math.min(previousLevel + 1, 5));
    }
  });

  test(`${type.name}: a success resets attempts, level and duration`, async () => {
    setup(type, { attempts: 4, lockLevel: 4, lastDuration: 900 });
    const { status: code, data } = await verify(type, type.passcode);
    assert.equal(code, 200);
    assert.equal(data.remainingAttempts, 5);
    assert.equal(data.lockLevel, 0);
    assert.equal(db.row().security_passcode_failed_attempts, 0);
    assert.equal(db.row().security_passcode_lock_level, 0);
    assert.equal(db.row().security_passcode_last_lock_duration_seconds, null);
  });

  test(`${type.name}: excessive requests without wrong passcodes hit the request cap, not the lockout`, async () => {
    setup(type);
    let last;
    for (let i = 0; i < 61; i += 1) last = await verify(type, type.passcode);

    assert.equal(last.status, 429, 'the volumetric backstop still applies');
    assert.match(last.data.error, /Too many Security Passcode requests/);
    assert.doesNotMatch(last.data.error, /request limit, not a lockout/);
    assert.doesNotMatch(last.data.error, /incorrect Security Passcode attempts/i);
    assert.equal(last.data.remainingAttempts, undefined, 'a 429 carries no lockout state to overwrite the UI');
    assert.equal(db.row().security_passcode_failed_attempts, 0);
  });

  test(`${type.name}: a locked account never consumes the request bucket`, async () => {
    setup(type, { lockedUntil: new Date(Date.now() + 10 * 60 * 1000) });
    const results = await Promise.all(Array.from({ length: 70 }, () => verify(type, type.wrong)));
    assert.ok(results.every((r) => r.status === 423));
    assert.ok(results.every((r) => r.data.remainingSeconds > 0));
  });

  test(`${type.name}: concurrent wrong guesses are all counted and lock exactly once`, async () => {
    setup(type);
    await Promise.all(wrongTimes(type, 3));
    const results = await Promise.all(Array.from({ length: 3 }, () => verify(type, type.wrong)));
    assert.ok(results.some((r) => r.status === 423));
    assert.equal(db.row().security_passcode_failed_attempts, 5);
    assert.equal(db.row().security_passcode_lock_level, 1);
  });

  test(`${type.name}: 20 requests during lockout (wrong and correct) yield zero unlocks`, async () => {
    setup(type);
    await Promise.all(wrongTimes(type, 5));
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => verify(type, i % 2 ? type.passcode : type.wrong))
    );
    assert.ok(results.every((r) => r.status === 423), 'every request during lockout must be 423');
    assert.equal(results.filter((r) => r.status === 200).length, 0, 'no verification may succeed while locked');
    assert.equal(db.row().security_passcode_failed_attempts, 5, 'locked requests never count');
  });

  test(`${type.name}: rapid repeated clicks lock at the fifth and never exceed it`, async () => {
    setup(type);
    const results = [];
    for (let i = 0; i < 25; i += 1) results.push(await verify(type, type.wrong));
    assert.equal(results.filter((r) => r.status === 401).length, 4);
    assert.equal(results.filter((r) => r.status === 423).length, 21);
    assert.equal(db.row().security_passcode_failed_attempts, 5);
    assert.equal(db.row().security_passcode_lock_level, 1);
  });

  test(`${type.name}: a former bypass email is still locked out`, async () => {
    setup(type, { email: 'jerickomilig@gmail.com' });
    for (let i = 0; i < 5; i += 1) await verify(type, type.wrong);
    const { status: code, data } = await verify(type, type.wrong);
    assert.equal(code, 423);
    assert.equal(data.lockoutDurationSeconds, 30);
  });
}

test('no account-level passcode-lockout exemption exists in code or config', () => {
  const routes = fs.readFileSync(path.resolve(__dirname, '../routes/securityPasscodeRoutes.js'), 'utf8');
  const exampleEnv = fs.readFileSync(path.resolve(__dirname, '../.env.example'), 'utf8');
  assert.doesNotMatch(routes, /PASSCODE_LOCKOUT_BYPASS_EMAIL|isLockoutBypassed|bypassLockout/);
  assert.doesNotMatch(exampleEnv, /^\s*PASSCODE_LOCKOUT_BYPASS_EMAIL=/m);
});

test('a backend restart keeps the active lockout for both types', async () => {
  for (const type of TYPES) {
    setup(type);
    await Promise.all(wrongTimes(type, 5));
    const lockedUntil = db.row().security_passcode_locked_until;
    assert.ok(lockedUntil, `${type.name} must be locked before the restart`);

    // A fresh module load creates fresh in-memory rate limiters but the same
    // persistent store — the only thing a real restart changes.
    delete require.cache[require.resolve('../routes/securityPasscodeRoutes')];
    const previousLoad = Module._load;
    Module._load = function patchedLoad(request, parent, isMain) {
      if (request === '../config/db') return { pool: fakePool };
      if (request === '../middleware/auth') {
        return {
          requireSession: (req, res, next) => {
            req.user = { ...sessionUser };
            next();
          },
        };
      }
      return previousLoad.call(this, request, parent, isMain);
    };
    const restartedRoutes = require('../routes/securityPasscodeRoutes');
    Module._load = previousLoad;

    const restartedApp = express();
    restartedApp.use(express.json());
    restartedApp.use('/api/account', restartedRoutes);
    const restartedServer = await new Promise((resolve) => {
      const listener = restartedApp.listen(0, '127.0.0.1', () => resolve(listener));
    });
    try {
      const response = await fetch(
        `http://127.0.0.1:${restartedServer.address().port}/api/account/security-passcode/verify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: type.passcode }),
        }
      );
      assert.equal(response.status, 423, `${type.name} must stay locked after restart`);
      const data = await response.json();
      assert.equal(data.lockedUntil, new Date(lockedUntil).toISOString());
      assert.equal(db.row().security_passcode_failed_attempts, 5);
    } finally {
      await new Promise((resolve) => restartedServer.close(resolve));
    }
  }
});

test('PIN and Alphanumeric produce byte-identical lockout traces for the same scenario', async () => {
  const traces = {};
  for (const type of TYPES) {
    setup(type);
    const trace = [];
    for (let i = 0; i < 4; i += 1) {
      const r = await verify(type, type.wrong);
      trace.push([r.status, r.data.failedAttempts, r.data.remainingAttempts]);
    }
    const fifth = await verify(type, type.wrong);
    trace.push([fifth.status, fifth.data.lockLevel, fifth.data.lockoutDurationSeconds, fifth.data.remainingAttempts]);
    const correct = await verify(type, type.passcode);
    trace.push([correct.status, correct.data.lockLevel, correct.data.remainingAttempts]);
    traces[type.name] = trace;
  }
  assert.deepEqual(traces.pin, traces.alphanumeric);
});
