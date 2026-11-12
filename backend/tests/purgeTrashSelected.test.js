const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/recordStateController.js');
const originalLoad = Module._load;

let queryRows = [];
let connectionCalls = [];
let poolConnectionCalls = 0;

const connection = {
  async beginTransaction() {
    connectionCalls.push(['begin']);
  },
  async commit() {
    connectionCalls.push(['commit']);
  },
  async rollback() {
    connectionCalls.push(['rollback']);
  },
  release() {
    connectionCalls.push(['release']);
  },
  async query(sql, values = []) {
    connectionCalls.push(['query', sql, values]);
    if (sql.includes('SELECT personnel_id, CONCAT(first_name')) {
      return [queryRows, []];
    }
    if (sql.includes('SELECT contract_information_id FROM contract_employment')) {
      return [[{ contract_information_id: Number(values[0]) + 1000 }], []];
    }
    return [{ affectedRows: 1 }, []];
  },
};

const pool = {
  async getConnection() {
    poolConnectionCalls += 1;
    return connection;
  },
};

Module._load = function loadWithRecordStateStubs(request, parent, isMain) {
  if (parent?.filename === controllerPath) {
    if (request === '../config/db') return { pool };
    if (request === '../utils/logger') {
      return { createLogger: () => ({ info() {}, warn() {}, error() {} }), formatError: String };
    }
    if (request === '../utils/auditLogger') {
      return {
        MODULES: {},
        shortName: (name) => name,
        logEmployeeEvent() {},
        logSystemEvent() {},
      };
    }
    if (request === './employeeController') return { contractQuery: '' };
    if (request === '../utils/plantillaGuard') {
      return { findPlantillaOccupant() {}, plantillaConflictMessage() {} };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { purgeTrashSelected } = require('../controllers/recordStateController');
Module._load = originalLoad;

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('rejects empty selected IDs without opening a database connection', async () => {
  poolConnectionCalls = 0;
  const res = mockRes();

  await purgeTrashSelected({ body: { ids: [] }, headers: {} }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(poolConnectionCalls, 0);
});

test('rejects non-numeric selected IDs before opening a database connection', async () => {
  poolConnectionCalls = 0;
  const res = mockRes();

  await purgeTrashSelected({ body: { ids: [11, true] }, headers: {} }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(poolConnectionCalls, 0);
});

test('permanently deletes only the selected trashed records in one transaction', async () => {
  queryRows = [
    { personnel_id: 11, full_name: 'Test One' },
    { personnel_id: 12, full_name: 'Test Two' },
  ];
  connectionCalls = [];
  const res = mockRes();

  await purgeTrashSelected({ body: { ids: [11, 12] }, headers: {} }, res);

  assert.equal(res.body.purged, 2);
  assert.deepEqual(res.body.ids, [11, 12]);
  assert.deepEqual(connectionCalls[0], ['begin']);
  assert.equal(connectionCalls.filter(([kind]) => kind === 'commit').length, 1);
  assert.equal(connectionCalls.filter(([kind]) => kind === 'rollback').length, 0);
  assert.equal(
    connectionCalls.filter(([kind, sql]) => kind === 'query' && sql.startsWith('DELETE')).length,
    16,
  );
  assert.deepEqual(
    connectionCalls
      .filter(([kind, sql]) => kind === 'query' && sql.includes('DELETE FROM contract_information') && sql.includes('contract_information_id IN'))
      .map(([, , values]) => values),
    [[1011], [1012]],
  );
});

test('rolls back without deleting when any selected record is not trashed', async () => {
  queryRows = [{ personnel_id: 11, full_name: 'Test One' }];
  connectionCalls = [];
  const res = mockRes();

  await purgeTrashSelected({ body: { ids: [11, 12] }, headers: {} }, res);

  assert.equal(res.statusCode, 404);
  assert.equal(connectionCalls.filter(([kind]) => kind === 'rollback').length, 1);
  assert.equal(connectionCalls.filter(([kind]) => kind === 'commit').length, 0);
  assert.equal(
    connectionCalls.filter(([kind, sql]) => kind === 'query' && sql.startsWith('DELETE')).length,
    0,
  );
});
