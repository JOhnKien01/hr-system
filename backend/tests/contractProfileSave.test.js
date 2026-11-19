// Contract of Service profile — inline "save one field" regression tests.
//
// The profile used to PUT the whole record for every single-field edit, so an
// unrelated stored value the user never touched (e.g. a legacy 13–15 digit
// TIN, or a civil status outside the current allowlist) made EVERY save fail
// validation. These tests pin the fix: the endpoint only writes the keys the
// request carries, and the profile only sends the edited field.
//
// Runs offline (no database): Module._load swaps the controller's DB and log
// dependencies for stubs, the same way purgeTrashSelected.test.js does.
//
// Run with:  node --test tests/contractProfileSave.test.js
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/employeeController.js');
const originalLoad = Module._load;

let calls = [];
let scenario = {};

function resetScenario(overrides = {}) {
  calls = [];
  scenario = {
    contactRow: true,
    bridgeId: 77,
    employmentId: 88,
    csrId: 55,
    bridgeTypeId: 3,
    duplicateTinName: null,
    statusTypeId: 3,
    eligibilityId: 9,
    ...overrides,
  };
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
    const text = String(sql).replace(/\s+/g, ' ');
    calls.push(['query', text, values]);

    if (text.includes('COALESCE(tin_number')) {
      return [scenario.duplicateTinName
        ? [{ personnel_id: 9, first_name: scenario.duplicateTinName, middle_name: '', last_name: '' }]
        : [], []];
    }
    // rejectHistoricalWrite's existence guard (SELECT personnel_id, ..., archived_at ...)
    if (text.includes('archived_at')) {
      return [[{
        personnel_id: 5,
        first_name: 'Maria',
        middle_name: 'S',
        last_name: 'Santos',
        archived_at: null,
        trashed_at: null,
        deleted_at: null,
      }], []];
    }
    if (text.includes('SELECT first_name, middle_name, last_name FROM personnel')) {
      return [[{ first_name: 'Maria', middle_name: 'S', last_name: 'Santos' }], []];
    }
    if (text.includes('SELECT personnel_id FROM contact_information')) {
      return [scenario.contactRow ? [{ personnel_id: 5 }] : [], []];
    }
    if (text.includes('FROM contract_employment ce')) {
      return [[{
        contract_employment_id: scenario.employmentId,
        contract_information_id: scenario.bridgeId,
        contract_employment_type_id: scenario.bridgeTypeId,
        contract_type: 'Contract of Service',
      }], []];
    }
    if (text.includes('FROM contract_service_record')) {
      return [[{
        contract_service_record_id: scenario.csrId,
        contract_employment_id: scenario.employmentId,
        date_from: '2026-01-05',
        date_to: '2026-12-31',
        separation_cause: null,
        contract_employment_type_id: scenario.bridgeTypeId,
        type_name: 'Contract of Service',
      }], []];
    }
    if (text.includes('SELECT contract_employment_type_id FROM contract_employment_types')) {
      const known = values[0] === 'Job Order' || values[0] === 'Contract of Service';
      return [known ? [{ contract_employment_type_id: scenario.statusTypeId }] : [], []];
    }
    if (text.includes('SELECT eligibility_id FROM eligibility')) {
      return [[{ eligibility_id: scenario.eligibilityId }], []];
    }

    return [{ affectedRows: 1, insertId: 1 }, []];
  },
};

const pool = {
  async getConnection() {
    return connection;
  },
  async query() {
    return [[], []];
  },
};

Module._load = function loadWithContractStubs(request, parent, isMain) {
  if (parent?.filename === controllerPath) {
    if (request === '../config/db') return { pool };
    if (request === '../utils/logger') {
      return { createLogger: () => ({ info() {}, warn() {}, error() {} }), formatError: String };
    }
    if (request === '../utils/auditLogger') {
      return {
        MODULES: {},
        shortName: (name) => name,
        actionMethod: () => 'updated',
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

const { updateContractEmployee } = require('../controllers/employeeController');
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

async function save(body, id = '5') {
  const res = mockRes();
  await updateContractEmployee({ params: { id }, body, headers: {} }, res);
  // The handler audits after responding; let that settle.
  await new Promise((resolve) => setTimeout(resolve, 10));
  return res;
}

const executed = (fragment) =>
  calls.filter(([kind, sql]) => kind === 'query' && sql.includes(fragment));

test('saving just the Date of Separation writes only that column', async () => {
  resetScenario();

  const res = await save({ separation_date: '2027-03-15' });

  assert.equal(res.statusCode, 200);

  const updates = executed('UPDATE contract_service_record SET');
  assert.equal(updates.length, 1);
  assert.match(updates[0][1], /SET date_to = \?/);
  assert.doesNotMatch(updates[0][1], /date_from/);
  assert.deepEqual(updates[0][2], ['2027-03-15', 55]);
  // The parent contract_information is never rewritten by a period edit.
  assert.equal(executed('UPDATE contract_information SET').length, 0);

  // No other table is rewritten, and the untouched stored TIN is never
  // re-checked or re-validated.
  assert.equal(executed('UPDATE personnel').length, 0);
  assert.equal(executed('UPDATE contact_information').length, 0);
  assert.equal(executed('COALESCE(tin_number').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'commit'));
});

test('saving the Date of Separation is never blocked by a legacy stored TIN', async () => {
  resetScenario();

  // The profile no longer sends the stored TIN on an unrelated edit, so the
  // record can hold any legacy value without breaking this save.
  const res = await save({ separation_date: '2027-03-15' });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.error, undefined);
  assert.ok(!JSON.stringify(calls).includes('tin_number'));
});

test('clearing the Date of Separation stores NULL', async () => {
  resetScenario();

  const res = await save({ separation_date: '' });

  assert.equal(res.statusCode, 200);
  const update = executed('SET date_to = ?')[0];
  assert.deepEqual(update[2], [null, 55]);
});

test('a separation date before the stored start date is rejected', async () => {
  resetScenario();

  const res = await save({ separation_date: '2025-12-31' });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.fields.separation_date, /earlier than the contract start date/i);
  assert.equal(executed('UPDATE contract_service_record SET').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'rollback'));
});

// The stored period is 2026-01-05 → 2026-12-31; moving only the start date
// past the end must fail against the stored end date too.
test('a start date after the stored separation date is rejected', async () => {
  resetScenario();

  const res = await save({ engagement_date: '2027-01-01' });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.fields.engagement_date, /earlier than the contract start date/i);
  assert.equal(executed('UPDATE contract_service_record SET').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'rollback'));
});

test('a separation date equal to the start date is accepted', async () => {
  resetScenario();

  const res = await save({ engagement_date: '2026-12-31' });

  assert.equal(res.statusCode, 200);
  assert.equal(executed('UPDATE contract_service_record SET').length, 1);
});

test('saving eligibility persists through personnel_eligibility', async () => {
  resetScenario();

  const res = await save({ eligibility: 'Career Service Professional' });

  assert.equal(res.statusCode, 200);
  assert.equal(executed('UPDATE personnel').length, 0);
  assert.equal(executed('DELETE FROM personnel_eligibility').length, 1);
  assert.ok(
    executed('INSERT INTO personnel_eligibility').length === 1,
    'the eligibility link is inserted',
  );
});

test('changing the TIN reports a duplicate as a field-level 409', async () => {
  resetScenario({ duplicateTinName: 'Other Person' });

  const res = await save({ tin_id: '129687942000' });

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /already registered/i);
  assert.match(res.body.fields.tin_id, /already registered/i);
  assert.equal(executed('UPDATE personnel').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'rollback'));
});

test('an unknown employment status fails instead of reporting success', async () => {
  resetScenario();

  const res = await save({ employment_status_name: 'Nope' });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /valid employment status/i);
  assert.equal(executed('UPDATE contract_employment SET').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'rollback'));
});

test('saving just the Residential Address writes the contact address column', async () => {
  resetScenario();

  const res = await save({ residential_address: '123 MAIN STREET' });

  assert.equal(res.statusCode, 200);
  const updates = executed('UPDATE contact_information SET');
  assert.equal(updates.length, 1);
  assert.match(updates[0][1], /SET address = \?/);
  assert.deepEqual(updates[0][2], ['123 MAIN STREET', '5']);
  assert.equal(executed('UPDATE personnel').length, 0);
});

test('editing email creates the missing contact row instead of dropping it', async () => {
  resetScenario({ contactRow: false });

  const res = await save({ email: 'maria@example.com' });

  assert.equal(res.statusCode, 200);
  const insert = executed('INSERT INTO contact_information')[0];
  assert.ok(insert, 'contact row is inserted');
  assert.deepEqual(insert[2], ['5', 'maria@example.com']);
});

test('the full-record payload still updates every section', async () => {
  resetScenario();

  const res = await save({
    first_name: 'Maria',
    middle_name: 'S',
    last_name: 'Santos',
    sex: 'Female',
    date_of_birth: '1990-05-15',
    civil_status: 'Married',
    citizenship: 'Filipino',
    tin_id: '129687942000',
    email: 'maria@example.com',
    contact_number: '+639171234567',
    engagement_date: '2026-01-05',
    separation_date: '2026-12-31',
    employment_status_name: 'Contract of Service',
    separation_cause: 'Did Not Renew Contract',
    position: 'Administrative Aide',
    eligibility: 'Career Service Professional',
  });

  assert.equal(res.statusCode, 200);
  assert.equal(executed('UPDATE personnel').length, 1);
  assert.equal(executed('UPDATE contact_information').length, 1);
  assert.equal(executed('UPDATE contract_service_record SET').length, 1);
  assert.equal(executed('UPDATE contract_information SET').length, 1);
  assert.equal(executed('UPDATE contract_employment SET').length, 1);
  assert.equal(executed('DELETE FROM personnel_eligibility').length, 1);
});

test('an empty body is a no-op success', async () => {
  resetScenario();

  const res = await save({});

  assert.equal(res.statusCode, 200);
  assert.equal(executed('UPDATE ').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'commit'));
});
