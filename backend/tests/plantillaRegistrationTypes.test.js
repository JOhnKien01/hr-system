// Plantilla Add-form registration types:
//   new      = newly appointed -> one flagged Original Appointment in the
//              same transaction as the person.
//   existing = previously employed BEFORE HRIS -> a new person is created and
//              their REAL history is encoded (no appointment dated today).
// Both must create exactly one person and preserve history integrity.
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
let effectiveCount = 1;
let failServiceRecordInsert = false;
let nextServiceRecordId = 77;

const connection = {
  async beginTransaction() {},
  async commit() { commits += 1; },
  async rollback() { rollbacks += 1; },
  release() {},
  async query(sql, values = []) {
    const text = String(sql).replace(/\s+/g, ' ');
    calls.push([text, values]);

    if (/^\s*SELECT/i.test(text)) {
      if (text.includes('COUNT(*) AS total')) return [[{ total: effectiveCount }], []];
      if (text.includes('FROM official_employment WHERE official_employment_id = ? FOR UPDATE')) {
        return [[{ official_employment_id: 15, personnel_id: 42, plantilla_id: 9, step: 1 }], []];
      }
      if (text.includes('FROM official_employment WHERE personnel_id = ?')) {
        return [[{ official_employment_id: 15 }], []];
      }
      if (text.includes('sr.service_record_id, sr.plantilla_id')) {
        return [[{ service_record_id: nextServiceRecordId - 1, plantilla_id: 9 }], []];
      }
      if (text.includes('AS step FROM service_record sr')) return [[{ step: 1 }], []];
      return [[], []];
    }

    if (text.includes('INSERT INTO service_record')) {
      if (failServiceRecordInsert) throw new Error('simulated service record insert failure');
      const insertId = nextServiceRecordId;
      nextServiceRecordId += 1;
      return [{ affectedRows: 1, insertId }, []];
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
  effectiveCount = 1;
  failServiceRecordInsert = false;
  nextServiceRecordId = 77;
}

const personFields = {
  employmentType: 'Official',
  firstName: 'JUAN',
  lastName: 'DOSAL',
  sex: 'Male',
  citizenship: 'Filipino',
  dateOfBirth: '1990-01-01',
  tin: '123456789012',
  eligibility: 'CIVIL SERVICE ELIGIBILITY',
  plantillaId: 9,
};

const newEmployeeBody = {
  ...personFields,
  registrationType: 'new',
  step: 3,
  appointmentDateFrom: '2026-01-01',
  initialDesignation: 'ENGINEER III',
  appointmentEmploymentStatusId: 2,
  appointmentSalary: '32000.00',
  officeEntityDivision: 'OFFICE OF THE SECRETARY',
};

const historicalBody = {
  ...personFields,
  registrationType: 'existing',
  historicalRecords: [
    {
      dateFrom: '2015-06-01', dateTo: '2019-03-31', designation: 'ENGINEER I',
      employmentStatusId: 2, salary: '22000', station: 'REGION VI',
      separationCause: 'Promotion', isOriginalAppointment: true,
    },
    {
      dateFrom: '2019-04-01', dateTo: '', designation: 'ENGINEER III',
      employmentStatusId: 2, salary: '32000', station: 'REGION VI',
      separationCause: '', isOriginalAppointment: false,
      plantillaId: 9,
    },
  ],
};

test('new registration creates one flagged Original Appointment and reconciles in the same transaction', async () => {
  reset();
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: { ...newEmployeeBody } }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.serviceRecordId, 77);
  assert.equal(commits, 1);
  assert.equal(rollbacks, 0);

  const srInserts = calls.filter(([sql]) => sql.includes('INSERT INTO service_record'));
  assert.equal(srInserts.length, 1, 'exactly one service record for a newly appointed employee');
  assert.match(srInserts[0][0], /is_original_appointment/);
  assert.match(srInserts[0][0], /personnel_action_type/);
  assert.equal(srInserts[0][1][1], '2026-01-01');
  assert.equal(srInserts[0][1][2], 'ENGINEER III');
  assert.equal(srInserts[0][1][5], 'OFFICE OF THE SECRETARY');

  assert.ok(calls.some(([sql]) => sql.includes('FROM official_employment WHERE official_employment_id = ? FOR UPDATE')), 'reconciliation ran');
  assert.ok(calls.some(([sql, values]) =>
    sql.includes('UPDATE official_employment SET step = ?') && values[0] === 3), 'starting step is persisted');
  assert.deepEqual(published, [['employee.created', { id: 42 }]]);
});

test('a failed service record insert rolls back the whole registration', async () => {
  reset();
  failServiceRecordInsert = true;
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: { ...newEmployeeBody } }, res);

  assert.equal(res.statusCode, 500);
  assert.equal(rollbacks, 1);
  assert.equal(commits, 0);
  assert.deepEqual(published, []);
});

test('previously employed registration creates a new person and encodes the real history', async () => {
  reset();
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: historicalBody }, res);

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body.serviceRecordIds, [77, 78]);
  assert.equal(res.body.personnelId, 42);
  assert.equal(commits, 1);
  assert.equal(rollbacks, 0);

  assert.ok(calls.some(([sql]) => sql.includes('INSERT INTO personnel ')), 'the previously employed person is created');
  const srInserts = calls.filter(([sql]) => sql.includes('INSERT INTO service_record'));
  assert.equal(srInserts.length, 2, 'both historical records are encoded');
  assert.equal(srInserts[0][1][1], '2015-06-01', 'the real appointment date is preserved, not the registration date');
  assert.equal(srInserts[0][1][7], 'Promotion', 'the transaction cause is preserved');
  assert.equal(srInserts[0][1][9], 'APPOINTMENT', 'the encoded OA is an appointment');
  assert.equal(srInserts[0][1][10], 1, 'the encoded record carries the Original Appointment flag');
  assert.equal(srInserts[1][1][10], 0, 'only one record is flagged');
  assert.equal(srInserts[1][1][8], 9, 'historical plantilla item is preserved');

  assert.ok(calls.some(([sql]) => sql.includes('FROM official_employment WHERE official_employment_id = ? FOR UPDATE')), 'reconciliation derived current employment');
  assert.deepEqual(published, [['employee.created', { id: 42 }]]);
  assert.equal(audits.length, 1, 'the create is audited');
});

test('a previously employed history with no effective record is rejected before commit', async () => {
  reset();
  effectiveCount = 0;
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: historicalBody }, res);

  assert.equal(res.statusCode, 422);
  assert.match(res.body.error, /effective on or before today/);
  assert.equal(commits, 0);
  assert.equal(rollbacks, 1);
  assert.deepEqual(published, []);
});

test('an insert failure rolls back both the person and the encoded history', async () => {
  reset();
  failServiceRecordInsert = true;
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: historicalBody }, res);

  assert.equal(res.statusCode, 500);
  assert.equal(commits, 0);
  assert.equal(rollbacks, 1);
  assert.deepEqual(published, []);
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

test('previously employed registration requires personal fields and encoded history', async () => {
  const { historicalRecords: _records, ...noHistory } = historicalBody;
  const errors = await runCreateRules(noHistory);
  assert.match(errors.historicalRecords, /at least one historical/i);

  const { firstName: _first, ...noName } = historicalBody;
  assert.match((await runCreateRules(noName)).firstName, /required/);
});

test('history must mark exactly one Original Appointment that is the earliest record', async () => {
  const twoFlags = {
    ...historicalBody,
    historicalRecords: historicalBody.historicalRecords.map((r) => ({ ...r, isOriginalAppointment: true })),
  };
  assert.match((await runCreateRules(twoFlags)).historicalRecords, /exactly one/);

  const lateFlag = {
    ...historicalBody,
    historicalRecords: historicalBody.historicalRecords.map((r, i) => ({ ...r, isOriginalAppointment: i === 1 })),
  };
  assert.match((await runCreateRules(lateFlag)).historicalRecords, /earliest/);
});

test('a record cannot end before it starts', async () => {
  const reversed = {
    ...historicalBody,
    historicalRecords: [{
      ...historicalBody.historicalRecords[0],
      dateFrom: '2019-01-01',
      dateTo: '2018-01-01',
    }],
  };
  assert.match((await runCreateRules(reversed)).historicalRecords, /cannot end before/);
});

test('historical records cannot overlap a later transaction', async () => {
  const overlapping = {
    ...historicalBody,
    historicalRecords: [historicalBody.historicalRecords[0], {
      ...historicalBody.historicalRecords[1],
      dateFrom: '2019-01-01',
    }],
  };
  assert.match((await runCreateRules(overlapping)).historicalRecords, /chronological order/);
});
