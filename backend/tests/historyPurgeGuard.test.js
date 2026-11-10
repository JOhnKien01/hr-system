// History purge: passcode guard + transactional cleanup.
//
// POST /api/activity-logs/purge used to delete audit_log/system_log for any
// signed-in session with no secret at all, and each DELETE was independent
// (partial purge on failure). It now requires the Security Passcode (the same
// guard as the Trash Bin purge) and commits both deletes plus the cleanup log
// record in one transaction.
//
// The real router/controller/guard run in a real Express app; the database is
// stubbed, so this covers enforcement and ordering without touching MySQL.
//
// Run with:  node tests/historyPurgeGuard.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');
const express = require('express');

const PASSCODE = 'Secret123';

let passcodeRow;
let events;
let state;
let connectionEvents;

function freshPasscodeRow(overrides = {}) {
  return {
    security_passcode_hash: bcrypt.hashSync(PASSCODE, 4),
    security_passcode_failed_attempts: 0,
    security_passcode_locked_until: null,
    ...overrides,
  };
}

const fakePool = {
  async execute(sql) {
    if (sql.includes('SELECT security_passcode_hash')) return [[{ ...passcodeRow }]];
    if (sql.includes('security_passcode_failed_attempts = security_passcode_failed_attempts + 1')) {
      passcodeRow.security_passcode_failed_attempts += 1;
      if (passcodeRow.security_passcode_failed_attempts >= 20) {
        passcodeRow.security_passcode_locked_until = new Date(Date.now() + 15 * 60 * 1000);
      }
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('SELECT security_passcode_failed_attempts')) {
      return [[{
        security_passcode_failed_attempts: passcodeRow.security_passcode_failed_attempts,
        security_passcode_locked_until: passcodeRow.security_passcode_locked_until,
      }]];
    }
    if (sql.includes('security_passcode_failed_attempts = 0')) {
      passcodeRow.security_passcode_failed_attempts = 0;
      passcodeRow.security_passcode_locked_until = null;
      return [{ affectedRows: 1 }];
    }
    return [{ affectedRows: 1 }];
  },
  async query() {
    return [[]];
  },
  async getConnection() {
    return {
      async beginTransaction() { connectionEvents.push('begin'); },
      async query(sql) {
        if (sql.startsWith('DELETE FROM audit_log')) {
          connectionEvents.push('delete-audit');
          return [{ affectedRows: 2 }];
        }
        if (sql.startsWith('DELETE FROM system_log')) {
          connectionEvents.push('delete-system');
          return [{ affectedRows: 1 }];
        }
        if (sql.startsWith('INSERT INTO system_log')) {
          connectionEvents.push('insert-log');
          return [{ affectedRows: 1 }];
        }
        connectionEvents.push('other');
        return [{ affectedRows: 0 }];
      },
      async commit() {
        connectionEvents.push('commit');
        if (state.failCommit) throw new Error('commit failed');
      },
      async rollback() { connectionEvents.push('rollback'); },
      release() { connectionEvents.push('release'); },
    };
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../middleware/auth') {
    return { requireSession: (req, res, next) => { req.user = { id: 7, name: 'Maria Santos' }; next(); } };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const activityLogRoutes = require('../routes/activityLogRoutes');
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use('/api', activityLogRoutes);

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
  passcodeRow = freshPasscodeRow(
    overrides?.passcodeRow
      ? {
          security_passcode_failed_attempts: overrides.passcodeRow.failed ?? 0,
          security_passcode_locked_until: overrides.passcodeRow.locked ?? null,
        }
      : {},
  );
  state = { failCommit: false, ...overrides };
  events = [];
  connectionEvents = [];
}

async function purge(body) {
  const response = await fetch(`${baseUrl}/api/activity-logs/purge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

test('a purge without the Security Passcode never touches the database', async () => {
  reset();

  const { status, data } = await purge({ scope: 'all' });

  assert.equal(status, 400);
  assert.match(data.error, /Security Passcode/);
  assert.deepEqual(connectionEvents, []);
});

test('a wrong passcode is rejected and counted by the shared lockout', async () => {
  reset();

  const { status } = await purge({ scope: 'all', passcode: 'Wrong123' });

  assert.equal(status, 401);
  assert.equal(passcodeRow.security_passcode_failed_attempts, 1);
  assert.deepEqual(connectionEvents, []);
});

test('a correct passcode runs both deletes and the cleanup log in one transaction', async () => {
  reset();

  const { status, data } = await purge({ scope: 'all', passcode: PASSCODE });

  assert.equal(status, 200);
  assert.equal(data.purged, 3);
  assert.deepEqual(connectionEvents, [
    'begin',
    'delete-audit',
    'delete-system',
    'insert-log',
    'commit',
    'release',
  ]);
});

test('an invalid before date is rejected before the transaction', async () => {
  reset();

  const { status, data } = await purge({ scope: 'before', before: '2026-02-31', passcode: PASSCODE });

  assert.equal(status, 400);
  assert.match(data.error, /valid before date/i);
  assert.deepEqual(connectionEvents, []);
});

test('a failed commit rolls back and never leaks the SQL error', async () => {
  reset({ failCommit: true });

  const { status, data } = await purge({ scope: 'all', passcode: PASSCODE });

  assert.equal(status, 500);
  assert.equal(data.error, 'Could not clean up the history logs.');
  assert.equal(connectionEvents.includes('rollback'), true);
  assert.equal(connectionEvents.includes('commit'), true);
});

test('a locked account gets 423 before any delete runs', async () => {
  reset({ passcodeRow: { failed: 20, locked: new Date(Date.now() + 10 * 60 * 1000) } });

  const { status, data } = await purge({ scope: 'all', passcode: PASSCODE });

  assert.equal(status, 423);
  assert.ok(data.remainingSeconds > 0);
  assert.deepEqual(connectionEvents, []);
});
