// Progressive Security Passcode lockout — end-to-end against the real router
// with a stubbed database. Covers the full escalation lifecycle, server-side
// rejection while locked, cross-session sharing and audit events.
//
// Run with:  node tests/passcodeProgressiveLockout.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');
const express = require('express');

const { makeFakePasscodeDb, DURATIONS } = require('./helpers/fakePasscodeDb');

const PASSCODE = 'CurrentPass1';
const WRONG = 'WrongPass1';

let db;
let sessionUser = { id: 7, name: 'Maria Santos' };
let auditRows = [];
let nextUserId = 100;

const fakePool = {
  async execute(sql, params = []) {
    return db.execute(sql, params);
  },
  async query(sql, params = []) {
    if (sql.includes('INSERT INTO system_log')) {
      auditRows.push({ actor: params[0], action: params[1], description: params[2] });
      return [{ affectedRows: 1 }];
    }
    return [[]];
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

function reset(rowOverrides = {}) {
  db = makeFakePasscodeDb({
    hash: bcrypt.hashSync(PASSCODE, 4),
    ...rowOverrides,
  });
  // A fresh user per test keeps the per-user rate limiter out of the way.
  sessionUser = { id: nextUserId, name: 'Maria Santos' };
  nextUserId += 1;
  auditRows = [];
}

async function verify(passcode) {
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

function actions() {
  return auditRows.map((row) => row.action);
}

function expireLockout() {
  db.set({ security_passcode_locked_until: new Date(Date.now() - 1000) });
}

test('four wrong attempts are allowed and each reports the remaining attempts', async () => {
  reset();
  const expectedRemaining = [4, 3, 2, 1];

  for (let i = 0; i < 4; i += 1) {
    const { status: code, data } = await verify(WRONG);
    assert.equal(code, 401, `attempt ${i + 1} must not lock yet`);
    assert.equal(data.remainingAttempts, expectedRemaining[i]);
    assert.equal(data.failedAttempts, i + 1);
    assert.equal(db.row().security_passcode_locked_until, null);
  }
  assert.equal(db.row().security_passcode_failed_attempts, 4);
});

test('the fifth wrong attempt starts a 30-second lockout and is audited', async () => {
  reset();
  for (let i = 0; i < 4; i += 1) await verify(WRONG);

  const { status: code, data } = await verify(WRONG);

  assert.equal(code, 423);
  assert.equal(data.lockLevel, 1);
  assert.equal(data.lockoutDurationSeconds, 30);
  assert.ok(data.remainingSeconds > 0 && data.remainingSeconds <= 30);
  assert.equal(db.row().security_passcode_failed_attempts, 5);
  assert.ok(db.row().security_passcode_locked_until instanceof Date);
  assert.ok(actions().includes('security_passcode_lockout_started'));
  assert.ok(
    auditRows.some((row) => row.description.includes('level=1') && row.description.includes('duration=30s')),
    'the lockout audit row must record level and duration',
  );
  assert.ok(
    auditRows.every((row) => !row.description.includes(WRONG) && !row.description.includes(PASSCODE)),
    'passcode values must never be logged',
  );
});

test('verification while locked is rejected even with the correct passcode', async () => {
  reset();
  for (let i = 0; i < 5; i += 1) await verify(WRONG);
  const before = db.calls.length;

  const { status: code, data } = await verify(PASSCODE);

  assert.equal(code, 423);
  assert.match(data.error, /Too many incorrect Security Passcode attempts/i);
  assert.equal(db.row().security_passcode_failed_attempts, 5, 'a locked attempt must not extend the count');
  assert.equal(
    db.calls.slice(before).some((call) => call.sql.includes('JOIN (SELECT')),
    false,
  );
});

test('expiry clears the count but keeps the level; the next lockout lasts one minute', async () => {
  reset();
  for (let i = 0; i < 5; i += 1) await verify(WRONG);
  expireLockout();

  // The status endpoint (a refresh) reports the unlocked state with the level
  // preserved, and logs the expiry once.
  const loaded = await status();
  assert.equal(loaded.status, 200);
  assert.equal(loaded.data.lockedUntil, null);
  assert.equal(loaded.data.remainingAttempts, 5);
  assert.equal(loaded.data.lockLevel, 1);
  assert.ok(actions().includes('security_passcode_lockout_expired'));

  for (let i = 0; i < 5; i += 1) await verify(WRONG);
  assert.equal(db.row().security_passcode_lock_level, 2);
  assert.equal(db.row().security_passcode_last_lock_duration_seconds, 60);

  const { status: code, data } = await verify(WRONG);
  assert.equal(code, 423);
  assert.equal(data.lockLevel, 2);
  assert.equal(data.lockoutDurationSeconds, 60, 'the second lockout is one minute');
});

test('escalation continues through 5m, 15m and stops at 30m', async () => {
  for (let level = 2; level <= 6; level += 1) {
    // Seed the level left by an earlier expired lockout, then let the fifth
    // wrong attempt escalate it once more.
    const previousLevel = Math.min(level - 1, 5);
    reset({
      attempts: 4,
      lockLevel: previousLevel,
      lastDuration: DURATIONS[previousLevel - 1],
    });

    const { status: code, data } = await verify(WRONG);

    assert.equal(code, 423);
    const expectedLevel = Math.min(level, 5);
    assert.equal(data.lockLevel, expectedLevel);
    assert.equal(data.lockoutDurationSeconds, DURATIONS[expectedLevel - 1]);
    assert.equal(db.row().security_passcode_lock_level, expectedLevel);
    assert.equal(db.row().security_passcode_last_lock_duration_seconds, DURATIONS[expectedLevel - 1]);
  }
});

test('a successful unlock resets the consecutive failures and the escalation level', async () => {
  reset({ attempts: 4, lockLevel: 4, lastDuration: 900 });

  const { status: code, data } = await verify(PASSCODE);

  assert.equal(code, 200);
  assert.equal(data.remainingAttempts, 5);
  assert.equal(data.lockLevel, 0);
  assert.equal(db.row().security_passcode_failed_attempts, 0);
  assert.equal(db.row().security_passcode_lock_level, 0);
  assert.equal(db.row().security_passcode_last_lock_duration_seconds, null);
  assert.ok(actions().includes('security_passcode_unlock_succeeded'));
});

test('the lockout survives a refresh and another session on the same account', async () => {
  reset();
  for (let i = 0; i < 5; i += 1) await verify(WRONG);
  const lockedUntil = db.row().security_passcode_locked_until;

  // A "new session" is just a different req.user for the same account id; the
  // counter lives on the row, not in the browser or the session.
  sessionUser = { ...sessionUser, name: 'Other Device' };
  const loaded = await status();
  assert.equal(loaded.data.lockedUntil, new Date(lockedUntil).toISOString());
  assert.equal(loaded.data.lockLevel, 1);

  const { status: code } = await verify(PASSCODE);
  assert.equal(code, 423);
});

test('simultaneous wrong guesses are all counted and lock the account once', async () => {
  reset();
  for (let i = 0; i < 3; i += 1) await verify(WRONG);

  const results = await Promise.all(Array.from({ length: 3 }, () => verify(WRONG)));

  assert.ok(results.some((result) => result.status === 423), 'the batch must include the locking attempt');
  assert.equal(db.row().security_passcode_failed_attempts, 5, 'no guess may be lost');
  assert.equal(db.row().security_passcode_lock_level, 1, 'the lockout must escalate exactly once');
  assert.equal(
    actions().filter((action) => action === 'security_passcode_lockout_started').length,
    1,
    'only one lockout-start audit row',
  );
});

test('a wrong passcode on a destructive action shares the same counter', async () => {
  reset();
  for (let i = 0; i < 4; i += 1) await verify(WRONG);

  // The guard path is covered in purgePasscodeGuard.test.js; what matters here
  // is that the unlock route reports the same shared state to the UI.
  const loaded = await status();
  assert.equal(loaded.data.remainingAttempts, 1);
  assert.equal(loaded.data.failedAttempts, 4);
});

test('passcode rate-limit messages never advertise the removed fixed lockout', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const routes = ['securityPasscodeRoutes.js', 'activityLogRoutes.js', 'employeeRoutes.js'];

  for (const file of routes) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'routes', file), 'utf8');
    assert.doesNotMatch(source, /Too many Security Passcode attempts\. Please wait 15 minutes/);
    assert.match(source, /message: passcodeRateLimitMessage/);
  }

  // The request cap must not fire before the five-attempt lockout can report
  // its attempt state to the unlock screen.
  const verifySource = fs.readFileSync(
    path.join(__dirname, '..', 'routes', 'securityPasscodeRoutes.js'),
    'utf8'
  );
  assert.match(verifySource, /const verifyLimiter = makePasscodeLimiter\(60, \{/);
  assert.doesNotMatch(verifySource, /request limit, not a lockout/);
});

test('a locked account keeps its 423 countdown even when the request bucket is exhausted', async () => {
  reset({ lockedUntil: new Date(Date.now() + 10 * 60 * 1000) });

  // 70 requests exceed the 60/15 min bucket. Because verification while locked
  // is governed by the progressive lockout alone, none may become a 429.
  const results = await Promise.all(Array.from({ length: 70 }, () => verify(WRONG)));

  assert.ok(results.every(({ status }) => status === 423), 'locked requests must never hit the request cap');
  assert.ok(results.every(({ data }) => data.remainingSeconds > 0));
  assert.equal(db.row().security_passcode_failed_attempts, 0, 'locked requests never count as attempts');
});
