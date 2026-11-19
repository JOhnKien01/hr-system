// Service-record corrections and voiding.
//
// PUT used to rewrite the ledger silently and DELETE physically removed rows.
// Corrections now require a reason and append before/after values to
// service_record_audit; deletion is replaced by voiding (voided_at), which the
// ledger reads exclude.
//
// The controller runs against a fake DB connection, so ordering, validation
// and the audit write are covered without MySQL.
//
// Run with:  node tests/serviceRecordCorrections.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

const log = [];

function baseRecord(overrides = {}) {
  return {
    service_record_id: 41,
    official_employment_id: 9,
    date_from: '2020-01-01',
    date_to: '2020-12-31',
    designation: 'Clerk',
    employment_status_id: 2,
    salary: 20000,
    station_name: 'Main Office',
    place_of_assignment_id: null,
    leave_without_pay: 'None',
    separation_date: null,
    separation_cause: null,
    is_original_appointment: 0,
    voided_at: null,
    voided_by: null,
    void_reason: null,
    ...overrides,
  };
}

let record;
let overlapRows;
let updateCalls;
let auditRows;
let connection;

connection = {
  async beginTransaction() {},
  async commit() {},
  async rollback() {},
  release() {},
  async query(sql, params = []) {
    log.push(sql.replace(/\s+/g, ' ').trim());

    if (sql.includes('FROM personnel WHERE personnel_id')) {
      return [[{ personnel_id: 5, archived_at: null, trashed_at: null, deleted_at: null }]];
    }
    if (sql.includes('FROM personnel_suspension')) return [[]];
    if (sql.includes('service_record_id <>')) {
      const rows = overlapRows;
      overlapRows = [];
      return [rows];
    }
    if (/SELECT sr\.\*/.test(sql) && sql.includes('FOR UPDATE')) {
      return [[{ ...record }]];
    }
    if (sql.includes('SELECT sr.service_record_id, sr.is_original_appointment')) {
      // Not the protected record in these scenarios.
      return [[{ service_record_id: 99, is_original_appointment: 1, total_records: 2 }]];
    }
    if (sql.includes('UPDATE service_record sr') && sql.includes('SET sr.date_from')) {
      updateCalls.push(params);
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('UPDATE service_record') && sql.includes('voided_at = NOW()')) {
      updateCalls.push(params);
      record = { ...record, voided_at: '2026-11-09 12:00:00', is_original_appointment: 0 };
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('INSERT INTO service_record_audit')) {
      auditRows.push(params);
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('SELECT service_record_id FROM service_record') && sql.includes('date_to IS NULL')) {
      return [[]];
    }
    if (sql.includes('SELECT service_record_id FROM service_record') && sql.includes('ORDER BY date_from DESC')) {
      return [[]];
    }
    // Post-mutation employment reconciliation (same transaction).
    if (sql.includes('FROM official_employment WHERE official_employment_id = ? FOR UPDATE')) {
      return [[{ official_employment_id: 9, personnel_id: 5, plantilla_id: 7, step: 1 }]];
    }
    if (sql.includes('sr.service_record_id = COALESCE(')) {
      return [[{ service_record_id: 41, plantilla_id: 7 }]];
    }
    if (sql.includes('step_val') && sql.includes('JOIN official_employment oe')) {
      return [[{ step: 1 }]];
    }
    if (sql.includes('UPDATE official_employment SET plantilla_id')) {
      return [{ affectedRows: 1 }];
    }
    return [{ affectedRows: 1 }];
  },
};

const fakePool = { async getConnection() { return connection; }, async query() { return [[]]; } };

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  return originalLoad.call(this, request, parent, isMain);
};
const employeeController = require('../controllers/employeeController');
Module._load = originalLoad;

function response() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  return res;
}

function updateRequest(overrides = {}) {
  return {
    params: { id: '5', srId: '41' },
    user: { name: 'Maria Santos', email: 'maria@example.gov' },
    body: {
      date_from: '2020-01-01',
      date_to: '2020-12-31',
      designation: 'Clerk',
      salary: 20000,
      leave_without_pay: 'None',
      separation_cause: null,
      reason: 'Corrected salary from the appointment paper',
      ...overrides,
    },
  };
}

test.beforeEach(() => {
  record = baseRecord();
  overlapRows = [];
  updateCalls = [];
  auditRows = [];
  log.length = 0;
});

test('a correction without a reason is rejected before any write', async () => {
  const res = response();
  await employeeController.updateServiceRecord(updateRequest({ reason: '' }), res);

  assert.equal(res.statusCode, 400);
  assert.equal(updateCalls.length, 0);
  assert.equal(auditRows.length, 0);
});

test('a correction writes the row and an audit entry with old/new values', async () => {
  const res = response();
  await employeeController.updateServiceRecord(updateRequest({ designation: 'Senior Clerk' }), res);

  assert.equal(res.statusCode, 200);
  assert.equal(updateCalls.length, 1);
  assert.equal(updateCalls[0][2], 'Senior Clerk');
  assert.equal(auditRows.length, 1);

  const [serviceRecordId, personnelId, action, oldValuesJson, newValuesJson, reason, actor] = auditRows[0];
  assert.equal(serviceRecordId, '41');
  assert.equal(personnelId, '5');
  assert.equal(action, 'corrected');
  assert.equal(JSON.parse(oldValuesJson).designation, 'Clerk');
  assert.equal(JSON.parse(newValuesJson).designation, 'Senior Clerk');
  assert.equal(reason, 'Corrected salary from the appointment paper');
  assert.equal(actor, 'Maria Santos');
});

test('a voided entry cannot be corrected', async () => {
  record = baseRecord({ voided_at: '2026-11-01 08:00:00' });
  const res = response();
  await employeeController.updateServiceRecord(updateRequest(), res);

  assert.equal(res.statusCode, 409);
  assert.equal(updateCalls.length, 0);
});

test('date changes that overlap another active entry are rejected', async () => {
  overlapRows = [{ service_record_id: 42, date_from: '2020-12-01', date_to: '2021-06-30' }];
  const res = response();
  await employeeController.updateServiceRecord(updateRequest({ date_to: '2021-03-01' }), res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /overlap/i);
  assert.equal(updateCalls.length, 0);
});

test('voiding a record marks it, audits it and never deletes the row', async () => {
  const req = {
    params: { id: '5', srId: '41' },
    user: { name: 'Maria Santos', email: 'maria@example.gov' },
    body: { reason: 'Duplicate entry created during import' },
  };
  const res = response();
  await employeeController.voidServiceRecord(req, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /voided/i);
  assert.equal(updateCalls.length, 1);
  assert.equal(updateCalls[0][0], 'Maria Santos');
  assert.equal(updateCalls[0][1], 'Duplicate entry created during import');

  assert.equal(auditRows.length, 1);
  const [, , action, oldValuesJson, newValuesJson, reason] = auditRows[0];
  assert.equal(action, 'voided');
  assert.equal(JSON.parse(oldValuesJson).service_record_id, undefined);
  assert.equal(JSON.parse(oldValuesJson).designation, 'Clerk');
  assert.equal(JSON.parse(newValuesJson).void_reason, 'Duplicate entry created during import');
  assert.equal(reason, 'Duplicate entry created during import');

  assert.equal(
    log.some((sql) => /DELETE FROM service_record|DELETE sr FROM service_record/i.test(sql)),
    false,
    'voiding must not issue a physical DELETE'
  );
});

test('voiding without a reason is rejected before any write', async () => {
  const req = { params: { id: '5', srId: '41' }, user: {}, body: { reason: '  ' } };
  const res = response();
  await employeeController.voidServiceRecord(req, res);

  assert.equal(res.statusCode, 400);
  assert.equal(updateCalls.length, 0);
  assert.equal(auditRows.length, 0);
});

test('the Original Appointment cannot be voided through the API', async () => {
  record = baseRecord({ is_original_appointment: 1 });
  const req = {
    params: { id: '5', srId: '41' },
    user: { name: 'Maria Santos', email: 'maria@example.gov' },
    body: { reason: 'Trying to remove the initial appointment' },
  };
  const res = response();
  await employeeController.voidServiceRecord(req, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /Original Appointment records are protected/);
  assert.match(res.body.error, /authorized correction process/);
  assert.equal(updateCalls.length, 0, 'no void write');
  assert.equal(auditRows.length, 0, 'no audit row');
});
