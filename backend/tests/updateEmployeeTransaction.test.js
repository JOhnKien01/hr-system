// PUT /api/employees/:id: one transaction + plantilla occupancy guard.
//
// Before 2026-11 the personnel UPDATE committed immediately and the plantilla
// / eligibility steps ran as separate statements: a later 400/404 left the
// profile half-saved. The plantilla path also checked only that the item
// EXISTS, so the API could put two active officials on one item.
//
// The controller runs with a stub connection (no MySQL); ordering is asserted
// from the emitted events.
//
// Run with:  node tests/updateEmployeeTransaction.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

let events;
let state;

function fakeConnection() {
  return {
    async beginTransaction() { events.push('begin'); },
    async query(sql) {
      if (sql.includes('archived_at, trashed_at, deleted_at')) {
        return [[state.employeeRow]];
      }
      if (sql.includes('SELECT employment_type FROM personnel')) {
        return [[{ employment_type: 'Permanent' }]];
      }
      if (sql.includes('REPLACE(REPLACE(REPLACE')) {
        return state.duplicateTin ? [[{ personnel_id: 99, first_name: 'Other', middle_name: null, last_name: 'Person' }]] : [[]];
      }
      if (sql.includes('SELECT first_name, middle_name, last_name, sex')) {
        return [[state.before]];
      }
      if (sql.startsWith('UPDATE personnel SET')) {
        events.push('update-personnel');
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('FROM plantilla_information WHERE plantilla_id = ?')) {
        events.push('lock-plantilla');
        return [[{ plantilla_id: state.plantillaId }]];
      }
      if (sql.includes('FROM official_employment oe')) {
        events.push('check-occupant');
        return [state.occupant ? [state.occupant] : []];
      }
      if (sql.includes('FROM personnel_suspension')) {
        return [[]];
      }
      if (sql.startsWith('UPDATE official_employment')) {
        events.push('repoint');
        return [{ affectedRows: state.employmentMissing ? 0 : 1 }];
      }
      if (sql.includes('personnel_eligibility')) return [{}];
      return [{}];
    },
    async commit() {
      events.push('commit');
      if (state.failCommit) throw new Error('commit failed: secret SQL detail');
    },
    async rollback() { events.push('rollback'); },
    release() { events.push('release'); },
  };
}

const fakePool = {
  async query() { return [[]]; },
  async getConnection() { return fakeConnection(); },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  return originalLoad.call(this, request, parent, isMain);
};
const { updateEmployee } = require('../controllers/employeeController');
Module._load = originalLoad;

function reset(overrides = {}) {
  events = [];
  state = {
    employeeRow: {
      personnel_id: 5, first_name: 'Maria', middle_name: null, last_name: 'Santos',
      archived_at: null, trashed_at: null, deleted_at: null,
    },
    before: {
      first_name: 'Maria', middle_name: null, last_name: 'Santos', sex: 'Female',
      date_of_birth: '1990-01-01', civil_status: 1, citizenship: 1, tin_number: '123456789012',
    },
    plantillaId: 3,
    occupant: null,
    duplicateTin: false,
    employmentMissing: false,
    failCommit: false,
    ...overrides,
  };
}

function fakeReq(body = {}, id = '5') {
  return {
    params: { id },
    body: {
      first_name: 'Maria',
      middle_name: null,
      last_name: 'Santos',
      sex: 'Female',
      date_of_birth: '1990-01-01',
      civil_status_code: 1,
      citizenship_code: 1,
      tin: '123456789012',
      ...body,
    },
    user: { id: 7, name: 'HR Officer' },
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

test('a successful save commits all steps once', async () => {
  reset();
  const res = fakeRes();

  await updateEmployee(fakeReq({ plantillaId: 3 }), res);

  assert.equal(res.out.statusCode, 200);
  // Two lock reads: the existence check, then findPlantillaOccupant's own
  // `... FOR UPDATE` before it looks for an occupant.
  assert.deepEqual(events, [
    'begin',
    'update-personnel',
    'lock-plantilla',
    'lock-plantilla',
    'check-occupant',
    'repoint',
    'commit',
    'release',
  ]);
});

test('a plantilla conflict rolls back and names the occupant', async () => {
  reset({
    occupant: {
      personnel_id: 99, full_name: 'Jose Rizal', item_number: '12', plantilla_year: '2024',
      position_code: 'CEO', position_title: 'Chief',
    },
  });
  const res = fakeRes();

  await updateEmployee(fakeReq({ plantillaId: 3 }), res);

  assert.equal(res.out.statusCode, 409);
  assert.match(res.out.body.error, /Jose Rizal/);
  assert.equal(events.includes('repoint'), false);
  assert.equal(events.includes('commit'), false);
  assert.equal(events.includes('rollback'), true);
});

test('a missing official employment record rolls back the personnel update', async () => {
  reset({ employmentMissing: true });
  const res = fakeRes();

  await updateEmployee(fakeReq({ plantillaId: 3 }), res);

  assert.equal(res.out.statusCode, 400);
  assert.equal(events.includes('rollback'), true);
  assert.equal(events.includes('commit'), false);
});

test('a duplicate TIN is rejected before any write', async () => {
  reset({ duplicateTin: true });
  const res = fakeRes();

  await updateEmployee(fakeReq(), res);

  assert.equal(res.out.statusCode, 409);
  assert.equal(events.includes('update-personnel'), false);
  assert.equal(events.includes('rollback'), true);
});

test('a failed commit rolls back and hides the internal error text', async () => {
  reset({ failCommit: true });
  const res = fakeRes();

  await updateEmployee(fakeReq(), res);

  assert.equal(res.out.statusCode, 500);
  assert.equal(res.out.body.error, 'Could not save this employee. Please try again.');
  assert.equal(events.includes('rollback'), true);
});
