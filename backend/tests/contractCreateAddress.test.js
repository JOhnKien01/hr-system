// COS/JO create: the controller maps snake_case form keys to the canonical
// camelCase payload. Without residential_address in that map, a snake_case
// caller's address is silently dropped instead of reaching the DB.
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/employeeController.js');
const originalLoad = Module._load;
let calls = [];

const connection = {
  async beginTransaction() {},
  async commit() {},
  async rollback() {},
  release() {},
  async query(sql, values = []) {
    const text = String(sql).replace(/\s+/g, ' ');
    calls.push([text, values]);
    if (/^\s*SELECT/i.test(text)) return [[], []];
    if (text.includes('INSERT INTO personnel ')) {
      return [{ affectedRows: 1, insertId: 42 }, []];
    }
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
        logEmployeeEvent() {},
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

test('contract create writes a snake_case residential_address to contact_information', async () => {
  calls = [];
  const res = mockRes();
  await createEmployee({
    params: {},
    headers: {},
    user: {},
    body: {
      first_name: 'Juan',
      last_name: 'Dosal',
      sex: 'Male',
      civil_status: 'Single',
      citizenship: 'Filipino',
      date_of_birth: '1990-01-01',
      tin_id: '123456789012',
      employmentType: 'Contract',
      engagementDate: '2026-01-01',
      statusName: 'Job Order',
      residential_address: '123 MAIN STREET',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  const insert = calls.find(([sql]) => sql.includes('INSERT INTO contact_information'));
  assert.ok(insert, 'contact info insert exists');
  assert.equal(insert[1][insert[1].length - 1], '123 MAIN STREET');
});
