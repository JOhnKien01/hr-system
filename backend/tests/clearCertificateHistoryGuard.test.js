// Clear-certificate-history requires the account password.
//
// The endpoint deletes every certificate history row for one employee. The
// typed "DELETE" word only proves intent; before 2026-11 it was the ONLY check,
// so any signed-in session (or stolen cookie) could wipe a ledger. It now calls
// verifySessionPassword exactly like single-record deletion.
//
// Drives the real controller with a stub pool — no database, no files.
//
// Run with:  node tests/clearCertificateHistoryGuard.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');

const PASSWORD = 'CurrentPass1!';
const HASH = bcrypt.hashSync(PASSWORD, 4);

let queryCalls = [];
let connections = [];

const fakePool = {
  async query(sql, params = []) {
    queryCalls.push({ sql, params });
    if (sql.includes('FROM certificate_history')) return [[]];
    return [[]];
  },
  async getConnection() {
    const log = [];
    connections.push(log);
    return {
      async beginTransaction() { log.push('begin'); },
      async query(sql) { log.push(sql.trim().split(/\s+/)[0].toUpperCase()); },
      async commit() { log.push('commit'); },
      async rollback() { log.push('rollback'); },
      release() { log.push('release'); },
    };
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  return originalLoad.call(this, request, parent, isMain);
};
const controller = require('../controllers/auditHistoryController');
Module._load = originalLoad;

function reset() {
  queryCalls = [];
  connections = [];
}

function fakeReq(body = {}, id = '5') {
  return {
    params: { id },
    body,
    user: { id: 7, email: 'hr@dotr.gov.ph', password_hash: HASH },
  };
}

function fakeRes() {
  const out = { statusCode: 200, body: null };
  return {
    status(code) { out.statusCode = code; return this; },
    json(payload) { out.body = payload; return this; },
    out,
  };
}

test('missing password is rejected before any certificate row is read', async () => {
  reset();
  const res = fakeRes();

  await controller.clearEmployeeCertificates(fakeReq({ confirmation: 'DELETE' }), res);

  assert.equal(res.out.statusCode, 400);
  assert.match(res.out.body.error, /current password is required/i);
  assert.equal(queryCalls.length, 0, 'no DB access before the password check');
});

test('wrong password is rejected with 401 and touches no rows', async () => {
  reset();
  const res = fakeRes();

  await controller.clearEmployeeCertificates(
    fakeReq({ confirmation: 'DELETE', password: 'WrongPass1!' }),
    res,
  );

  assert.equal(res.out.statusCode, 401);
  assert.match(res.out.body.error, /incorrect password/i);
  assert.equal(queryCalls.length, 0);
});

test('the DELETE word alone is not enough even with a correct password absent', async () => {
  reset();
  const res = fakeRes();

  await controller.clearEmployeeCertificates(fakeReq({ password: PASSWORD }), res);

  assert.equal(res.out.statusCode, 400);
  assert.match(res.out.body.error, /type delete to confirm/i);
  assert.equal(queryCalls.length, 0);
});

test('confirmation word + correct password clears the history', async () => {
  reset();
  const res = fakeRes();

  await controller.clearEmployeeCertificates(
    fakeReq({ confirmation: 'delete', password: PASSWORD }),
    res,
  );

  assert.equal(res.out.statusCode, 200);
  assert.equal(res.out.body.cleared, 0);
  assert.equal(connections.length, 1);
  assert.deepEqual(connections[0], ['begin', 'DELETE', 'INSERT', 'commit', 'release']);
});
