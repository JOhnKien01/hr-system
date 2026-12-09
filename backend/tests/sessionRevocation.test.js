// Session revocation on credential changes.
//
// A password change / reset must not leave sessions that were established with
// the old password alive. The MySQL session store owns those rows, so
// destroyUserSessions(userId, { exceptSessionId }) selects them by the
// passport user id and deletes all but the caller's own session.
//
// The test stubs the pool and drives the helper directly (no real database).
//
// Run with:  node tests/sessionRevocation.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

let rows = [];
let queries = [];
let deleteBatches = [];

const fakePool = {
  async query(sql, params = []) {
    queries.push({ sql, params });
    if (sql.startsWith('SELECT session_id, data')) return [rows];
    if (sql.startsWith('DELETE FROM hris_sessions')) {
      deleteBatches.push(params);
      return [{ affectedRows: params.length }];
    }
    return [[]];
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  return originalLoad.call(this, request, parent, isMain);
};
const { destroyUserSessions } = require('../utils/sessionStore');
Module._load = originalLoad;

function sessionRow(id, userId) {
  return {
    session_id: id,
    data: JSON.stringify({ cookie: { maxAge: 1000 }, passport: { user: userId } }),
  };
}

function reset(list) {
  rows = list;
  queries = [];
  deleteBatches = [];
}

test('password change keeps the caller session and revokes the other devices', async () => {
  reset([
    sessionRow('current-session', 7),
    sessionRow('laptop-session', 7),
    sessionRow('phone-session', 7),
    sessionRow('someone-else', 8),
  ]);

  const revoked = await destroyUserSessions(7, { exceptSessionId: 'current-session' });

  assert.equal(revoked, 2);
  assert.deepEqual(deleteBatches, [['laptop-session', 'phone-session']]);
});

test('password reset revokes every session of the account', async () => {
  reset([
    sessionRow('current-session', 7),
    sessionRow('laptop-session', 7),
    sessionRow('someone-else', 8),
  ]);

  const revoked = await destroyUserSessions(7);

  assert.equal(revoked, 3 - 1);
  assert.deepEqual(deleteBatches, [['current-session', 'laptop-session']]);
});

test('a malformed session row is skipped, not fatal', async () => {
  reset([
    { session_id: 'corrupt', data: 'not-json' },
    sessionRow('valid', 7),
  ]);

  const revoked = await destroyUserSessions(7);

  assert.equal(revoked, 1);
  assert.deepEqual(deleteBatches, [['valid']]);
});

test('nothing is deleted when no session belongs to the user', async () => {
  reset([sessionRow('other', 8)]);

  const revoked = await destroyUserSessions(7);

  assert.equal(revoked, 0);
  assert.deepEqual(deleteBatches, []);
});

test('an invalid user id touches no database rows', async () => {
  reset([sessionRow('other', 8)]);

  assert.equal(await destroyUserSessions(undefined), 0);
  assert.equal(await destroyUserSessions('not-a-number'), 0);
  assert.equal(queries.length, 0);
});
