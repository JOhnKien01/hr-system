// Plantilla registration only creates the person and their plantilla
// assignment. Employment history (including the Original Appointment) belongs
// exclusively to the Service Records module.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/employeeController.js');
const validatorsPath = path.resolve(__dirname, '../middleware/validators.js');
const originalLoad = Module._load;
let calls = [];
let commits = 0;
let rollbacks = 0;
let published = [];
let audits = [];
let duplicateTinName = null;
let plantillaOccupant = null;

const connection = {
  async beginTransaction() {},
  async commit() { commits += 1; },
  async rollback() { rollbacks += 1; },
  release() {},
  async query(sql, values = []) {
    const text = String(sql).replace(/\s+/g, ' ');
    calls.push([text, values]);

    if (/^\s*SELECT/i.test(text)) {
      if (duplicateTinName && text.includes('FROM personnel') && text.includes('tin_number')) {
        return [[{ first_name: 'JUAN', last_name: 'CRUZ' }], []];
      }
      return [[], []];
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
        findPlantillaOccupant: async () => plantillaOccupant,
        plantillaConflictMessage: () => 'Plantilla item is already occupied.',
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
  duplicateTinName = null;
  plantillaOccupant = null;
}

const employeeBody = {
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
};

test('registration creates the person and plantilla assignment without any service record', async () => {
  reset();
  const res = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: { ...employeeBody } }, res);

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, { message: 'Employee created successfully', personnelId: 42 });
  assert.equal(commits, 1);
  assert.equal(rollbacks, 0);
  assert.ok(calls.some(([sql]) => sql.includes('INSERT INTO personnel ')), 'person created');
  assert.ok(calls.some(([sql]) => sql.includes('INSERT INTO official_employment ')), 'plantilla assigned');
  assert.equal(calls.filter(([sql]) => sql.includes('INSERT INTO service_record')).length, 0);
  assert.equal(calls.filter(([sql]) => sql.includes('is_original_appointment')).length, 0);
  assert.equal(calls.filter(([sql]) => sql.includes('FOR UPDATE')).length, 0, 'no history reconciliation');
  assert.deepEqual(published, [['employee.created', { id: 42 }]]);
  assert.equal(audits.length, 1, 'the create is audited');
});

test('stale registration-type fields from older clients are ignored, not written', async () => {
  reset();
  const res = mockRes();
  await createEmployee({
    params: {}, headers: {}, user: {},
    body: {
      ...employeeBody,
      registrationType: 'existing',
      historicalRecords: [{ dateFrom: '2015-06-01', designation: 'ENGINEER I', isOriginalAppointment: true }],
      appointmentDateFrom: '2026-01-01',
      initialDesignation: 'ENGINEER III',
      appointmentEmploymentStatusId: 2,
      appointmentSalary: '32000',
      officeEntityDivision: 'OFFICE OF THE SECRETARY',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, { message: 'Employee created successfully', personnelId: 42 });
  assert.equal(calls.filter(([sql]) => sql.includes('INSERT INTO service_record')).length, 0);
  assert.equal(calls.filter(([sql]) => sql.includes('UPDATE official_employment SET step')).length, 0);
  assert.equal(res.body.registrationType, undefined);
  assert.equal(res.body.serviceRecordId, undefined);
  assert.equal(res.body.serviceRecordIds, undefined);
});

test('duplicate TIN and plantilla conflicts still block registration', async () => {
  reset();
  duplicateTinName = 'JUAN CRUZ';
  const tinRes = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: { ...employeeBody } }, tinRes);
  assert.equal(tinRes.statusCode, 409);
  assert.match(tinRes.body.fields.tin, /already registered/);
  assert.equal(commits, 0);
  assert.equal(rollbacks, 1);

  reset();
  plantillaOccupant = { full_name: 'MARIA SANTOS' };
  const plantillaRes = mockRes();
  await createEmployee({ params: {}, headers: {}, user: {}, body: { ...employeeBody } }, plantillaRes);
  assert.equal(plantillaRes.statusCode, 409);
  assert.match(plantillaRes.body.error, /already occupied/);
  assert.equal(commits, 0);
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

test('registration still requires personal fields and the plantilla item', async () => {
  const { firstName: _first, ...noName } = employeeBody;
  assert.match((await runCreateRules(noName)).firstName, /required/);

  const { plantillaId: _item, ...noPlantilla } = employeeBody;
  assert.match((await runCreateRules(noPlantilla)).plantillaId, /required/);

  assert.deepEqual(await runCreateRules(employeeBody), {});
});

test('the create contract contains no registration-type or history fields', () => {
  const controller = fs.readFileSync(controllerPath, 'utf8');
  const validators = fs.readFileSync(validatorsPath, 'utf8');
  for (const source of [controller, validators]) {
    assert.doesNotMatch(source, /registrationType/);
    assert.doesNotMatch(source, /historicalRecords/);
  }
  assert.doesNotMatch(controller, /insertHistoricalServiceRecords|insertInitialOriginalAppointment|normalizeHistoricalRecords/);
  assert.match(controller, /findPlantillaOccupant\(connection, b\.plantillaId/);
  assert.match(controller, /findDuplicateTin\(connection, b\.tinNumber \|\| b\.tin\)/);
});
