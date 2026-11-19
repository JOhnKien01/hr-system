// Plantilla Add-form registration types: the New path must seed exactly one
// Original Appointment in the same transaction, and the Existing path must
// verify history without writing a duplicate person, OA or audit row.
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/employeeController.js');
const originalLoad = Module._load;
let calls = [];
let commits = 0;
let rollbacks = 0;
let published = [];
let audits = [];
let validCount = 1;
let effectiveRecordId = 25;
let failServiceRecordInsert = false;

const employeeRow = {
  employee_id: 5,
  first_name: 'JUAN',
  last_name: 'DOSAL',
  full_name: 'JUAN DOSAL',
  official_employment_id: 15,
  plantilla_id: 9,
  position_code: 'DOTrB',
  item_number: '001',
  plantilla_year: 2026,
  service_record_id: 25,
  designation: 'ENGINEER III',
  salary: 32000,
  employment_status_name: 'Permanent',
  step: 3,
  origin_appointment: '2020-01-01',
};

const connection = {
  async beginTransaction() {},
  async commit() { commits += 1; },
  async rollback() { rollbacks += 1; },
  release() {},
  async query(sql, values = []) {
    const text = String(sql).replace(/\s+/g, ' ');
    calls.push([text, values]);

    if (/^\s*SELECT/i.test(text)) {
      if (text.includes('COUNT(*) AS total FROM service_record')) {
        return [[{ total: validCount }], []];
      }
      if (text.includes('FROM personnel p')) {
        return [[{ ...employeeRow, service_record_id: effectiveRecordId }], []];
      }
      if (text.includes('FROM official_employment WHERE official_employment_id = ? FOR UPDATE')) {
        return [[{ official_employment_id: 15, personnel_id: 42, plantilla_id: 9, step: 1 }], []];
      }
      if (text.includes('FROM official_employment WHERE personnel_id = ?')) {
        return [[{ official_employment_id: 15 }], []];
      }
      if (text.includes('FROM plantilla_information WHERE plantilla_id = ?')) {
        return [[{ plantilla_id: 9 }], []];
      }
      if (text.includes('sr.service_record_id, sr.plantilla_id')) {
        return [[{ service_record_id: 77, plantilla_id: 9 }], []];
      }
      if (text.includes('AS step FROM service_record sr')) return [[{ step: 1 }], []];
      return [[], []];
    }

    if (text.includes('INSERT INTO service_record')) {
      if (failServiceRecordInsert) throw new Error('simulated OA insert failure');
      return [{ affectedRows: 1, insertId: 77 }, []];
    }
    if (text.includes('INSERT INTO personnel ')) return [{ affectedRows: 1, insertId: 42 }, []];
    return [{ affectedRows: 1, insertId: 1 }, []];
  },
};

const pool = {
  async getConnection() { return connection; },
  async query() { return [[], []]; },
};

Module._load = function loadWithStubs(request, parent, isMain) {
  if (parent?.filename === controllerPath) {
    if (request === '../config/db') return { pool };
    if (request === '../utils/logger') {
      return { createLogger: () => ({ info() {}, warn() {}, error() {}, debug() {} }), formatError: String };
    }
    if (request === '../utils/auditLogger') {
      return {
        MODULES: {},
        shortName: (name) => name,
        actionMethod: () => 'added',
        actionSeverity: () => 'info',
        logEmployeeEvent: (event) => audits.push(event),
        logSystemEvent() {},
      };
    }
    if (request === '../utils/plantillaGuard') {
      return {
        PlantillaConflictError: class extends Error {},
        findPlantillaOccupant() {},
        plantillaConflictMessage() {},
      };
    }
    if (request === '../utils/realtime') {
      return { publish: (...args) => published.push(args) };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { createEmployee } = require('../controllers/employeeController');
Module._load = originalLoad;

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.statusCode = this.statusCode ?? 200; this.body = payload; return this; },
  };
}

function reset() {
  calls = [];
  commits = 0;
  rollbacks = 0;
  published = [];
  audits = [];
  validCount = 1;
  effectiveRecordId = 25;
  failServiceRecordInsert = false;
}

const newEmployeeBody = {
  registrationType: 'new',
  employmentType: 'Official',
  firstName: 'JUAN',
  lastName: 'DOSAL',
  sex: 'Male',
  citizenship: 'Filipino',
  dateOfBirth: '1990-01-01',
  tin: '123456789012',
  eligibility: 'CIVIL SERVICE ELIGIBILITY',
  plantillaId: 9,
  step: 3,
  appointmentDateFrom: '2026-01-01',
  initialDesignation: 'ENGINEER III',
  appointmentEmploymentStatusId: 2,
  appointmentSalary: '32000.00',
  officeEntityDivision: 'OFFICE OF THE SECRETARY',
};

test('new registration creates one flagged Original Appointment and reconciles in the same transaction', async () => {
  reset();
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: { ...newEmployeeBody } }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.serviceRecordId, 77);
  assert.equal(commits, 1);
  assert.equal(rollbacks, 0);

  const oaInsert = calls.find(([sql]) => sql.includes('INSERT INTO service_record'));
  assert.ok(oaInsert, 'the new-employee path inserts a service record');
  assert.match(oaInsert[0], /is_original_appointment/);
  assert.match(oaInsert[0], /personnel_action_type/);
  assert.equal(oaInsert[1][1], '2026-01-01');
  assert.equal(oaInsert[1][2], 'ENGINEER III');
  assert.equal(oaInsert[1][5], 'OFFICE OF THE SECRETARY');
  assert.equal(oaInsert[1][6], 9);

  assert.ok(calls.some(([sql]) => sql.includes('FROM official_employment WHERE official_employment_id = ? FOR UPDATE')), 'reconciliation ran');
  assert.ok(calls.some(([sql, values]) =>
    sql.includes('UPDATE official_employment SET step = ?') && values[0] === 3), 'starting step is persisted');
  assert.deepEqual(published, [['employee.created', { id: 42 }]]);
});

test('a failed Original Appointment insert rolls back the whole registration', async () => {
  reset();
  failServiceRecordInsert = true;
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: { ...newEmployeeBody } }, res);

  assert.equal(res.statusCode, 500);
  assert.equal(rollbacks, 1);
  assert.equal(commits, 0);
  assert.deepEqual(published, []);
});

test('existing registration verifies history without inserting a person, OA or audit row', async () => {
  reset();
  const res = mockRes();
  await createEmployee({
    params: {}, headers: {}, user: {},
    body: { registrationType: 'existing', existingEmployeeId: 5 },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.registrationType, 'existing');
  assert.equal(res.body.personnelId, 5);
  assert.equal(res.body.currentEmployment.designation, 'ENGINEER III');
  assert.equal(res.body.currentEmployment.serviceRecordId, 25);
  assert.equal(commits, 1);
  assert.equal(rollbacks, 0);
  assert.equal(calls.filter(([sql]) => /^\s*INSERT/i.test(sql)).length, 0, 'no writes for an existing employee');
  assert.equal(audits.length, 0, 'no misleading "added employee" audit row');
  assert.deepEqual(published, []);
});

test('existing registration with no valid service record is rejected before any write', async () => {
  reset();
  validCount = 0;
  const res = mockRes();
  await createEmployee({
    params: {}, headers: {}, user: {},
    body: { registrationType: 'existing', existingEmployeeId: 5 },
  }, res);

  assert.equal(res.statusCode, 422);
  assert.match(res.body.error, /no valid Service Records/);
  assert.equal(commits, 0);
  assert.equal(rollbacks, 1);
  assert.equal(calls.filter(([sql]) => /^\s*INSERT/i.test(sql)).length, 0);
});

test('existing registration with no current effective record is rejected before any write', async () => {
  reset();
  effectiveRecordId = null;
  const res = mockRes();
  await createEmployee({
    params: {}, headers: {}, user: {},
    body: { registrationType: 'existing', existingEmployeeId: 5 },
  }, res);

  assert.equal(res.statusCode, 422);
  assert.match(res.body.error, /no current effective Service Record/);
  assert.equal(commits, 0);
  assert.equal(rollbacks, 1);
  assert.equal(calls.filter(([sql]) => /^\s*INSERT/i.test(sql)).length, 0);
});

// ── Request validation ────────────────────────────────────────────────────────
const { validationResult } = require('express-validator');
const { createEmployeeRules } = require('../middleware/validators');

async function runCreateRules(payload) {
  const req = { body: { ...payload }, params: {}, method: 'POST', path: '/' };
  for (const middleware of createEmployeeRules) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => middleware(req, {}, () => resolve()));
  }
  const errors = {};
  for (const err of validationResult(req).array()) {
    errors[err.path || err.param] = err.msg;
  }
  return errors;
}

test('new registration requires the initial appointment details', async () => {
  const { appointmentDateFrom, initialDesignation, appointmentEmploymentStatusId, appointmentSalary, officeEntityDivision, ...base } = newEmployeeBody;
  const errors = await runCreateRules(base);

  assert.match(errors.appointmentDateFrom, /valid original appointment date/);
  assert.match(errors.initialDesignation, /required/);
  assert.match(errors.appointmentEmploymentStatusId, /required/);
  assert.match(errors.appointmentSalary, /numeric value/);
  assert.match(errors.officeEntityDivision, /required/);
});

test('existing registration only needs the selected employee id', async () => {
  assert.deepEqual(await runCreateRules({ registrationType: 'existing', existingEmployeeId: 5 }), {});
});
