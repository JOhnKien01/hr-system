const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/employeeController.js');
const originalLoad = Module._load;

let calls = [];
let targetRecord = { contract_service_record_id: 91, contract_employment_id: 44 };
let historical = false;
let employeeExists = true;

function resetScenario() {
  calls = [];
  targetRecord = { contract_service_record_id: 91, contract_employment_id: 44 };
  historical = false;
  employeeExists = true;
}

const connection = {
  async beginTransaction() {
    calls.push(['begin']);
  },
  async commit() {
    calls.push(['commit']);
  },
  async rollback() {
    calls.push(['rollback']);
  },
  release() {
    calls.push(['release']);
  },
  async query(sql, values = []) {
    const text = String(sql).replace(/\s+/g, ' ').trim();
    calls.push(['query', text, values]);

    if (text.includes('archived_at') && text.startsWith('SELECT')) {
      return [employeeExists ? [{
        personnel_id: 5,
        first_name: 'Ada',
        middle_name: '',
        last_name: 'Combes',
        archived_at: historical ? '2026-01-01' : null,
        trashed_at: null,
        deleted_at: null,
      }] : [], []];
    }
    if (text.includes('FROM contract_service_record csr') && text.startsWith('SELECT')) {
      return [targetRecord ? [targetRecord] : [], []];
    }
    if (text.startsWith('DELETE csr FROM contract_service_record')) {
      return [{ affectedRows: 1 }, []];
    }
    return [{ affectedRows: 1 }, []];
  },
};

const pool = {
  async getConnection() {
    return connection;
  },
};

Module._load = function loadWithDeleteStubs(request, parent, isMain) {
  if (parent?.filename === controllerPath) {
    if (request === '../config/db') return { pool };
    if (request === '../utils/logger') {
      return { createLogger: () => ({ info() {}, warn() {}, error() {} }), formatError: String };
    }
    if (request === '../utils/auditLogger') {
      return {
        MODULES: {},
        shortName: (name) => name,
        actionMethod: () => 'deleted',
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

const { deleteContractServiceRecord } = require('../controllers/employeeController');
Module._load = originalLoad;

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.statusCode = this.statusCode ?? 200;
      this.body = payload;
      return this;
    },
  };
}

async function remove(employeeId = '5', recordId = '91') {
  const res = mockRes();
  await deleteContractServiceRecord({ params: { id: employeeId, recordId } }, res);
  return res;
}

test('deletes only the requested contract period for the employee and commits', async () => {
  resetScenario();

  const res = await remove();

  assert.equal(res.statusCode, 200);
  const deletion = calls.find(([kind, sql]) =>
    kind === 'query' && sql.startsWith('DELETE csr FROM contract_service_record'),
  );
  assert.deepEqual(deletion[2], ['91', '5']);
  assert.match(deletion[1], /ce\.personnel_id = \?/);
  assert.ok(calls.some(([kind]) => kind === 'commit'));
  assert.ok(!calls.some(([kind]) => kind === 'rollback'));
});

test('does not delete a contract period owned by another employee', async () => {
  resetScenario();
  targetRecord = null;

  const res = await remove('5', '404');

  assert.equal(res.statusCode, 404);
  assert.ok(!calls.some(([kind, sql]) =>
    kind === 'query' && sql.startsWith('DELETE csr FROM contract_service_record'),
  ));
  assert.ok(calls.some(([kind]) => kind === 'rollback'));
});

test('refuses deletion from archived contract profiles', async () => {
  resetScenario();
  historical = true;

  const res = await remove();

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, 'HISTORICAL_RECORD');
  assert.ok(!calls.some(([kind, sql]) =>
    kind === 'query' && sql.startsWith('DELETE csr FROM contract_service_record'),
  ));
});

test('returns not found when the employee does not exist', async () => {
  resetScenario();
  employeeExists = false;

  const res = await remove('404', '91');

  assert.equal(res.statusCode, 404);
  assert.ok(!calls.some(([kind, sql]) =>
    kind === 'query' && sql.startsWith('DELETE csr FROM contract_service_record'),
  ));
});
