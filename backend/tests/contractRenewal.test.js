// Contract of Service — Manage Contract decision tests.
//
// Pins the renewal contract: the current (latest) contract_service_record
// period is CLOSED with its own dates kept, the renewed term is INSERTED as a
// new period, and the parent contract_information row is never rewritten.
// A repeated/shorter renewal is rejected and writes nothing.
//
// Runs offline (no database): Module._load swaps the controller's DB and log
// dependencies for stubs, the same way contractProfileSave.test.js does.
//
// Run with:  node --test tests/contractRenewal.test.js
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/employeeController.js');
const originalLoad = Module._load;

let calls = [];
let periods = [];
let nextPeriodId = 100;
let serviceRecordQuery = '';

function resetScenario() {
  calls = [];
  serviceRecordQuery = '';
  nextPeriodId = 100;
  periods = [
    {
      contract_service_record_id: 55,
      contract_employment_id: 88,
      date_from: '2028-11-11',
      date_to: '2029-11-30',
      separation_cause: null,
      contract_employment_type_id: 2,
      type_name: 'Job Order',
    },
  ];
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

    // requireEmployeeRow's active-record guard.
    if (text.includes('archived_at') && text.startsWith('SELECT')) {
      return [
        [{
          personnel_id: 5,
          first_name: 'Ada',
          middle_name: '',
          last_name: 'Combes',
          archived_at: null,
          trashed_at: null,
          deleted_at: null,
        }],
        [],
      ];
    }
    if (text.startsWith('SELECT CONCAT_WS')) {
      return [[{ full_name: 'Ada Combes' }], []];
    }
    if (text.includes('FROM contract_employment ce')) {
      return [
        [{
          contract_employment_id: 88,
          contract_information_id: 77,
          contract_employment_type_id: 2,
          contract_type: 'Job Order',
        }],
        [],
      ];
    }
    if (text.startsWith('SELECT') && text.includes('FROM contract_service_record')) {
      const latest = [...periods].sort(
        (a, b) => b.contract_service_record_id - a.contract_service_record_id,
      )[0];
      return [latest ? [{ ...latest }] : [], []];
    }
    if (text.includes('CURDATE()')) {
      return [[{ today: '2029-11-15' }], []];
    }
    if (text.startsWith('UPDATE contract_service_record')) {
      const id = values[values.length - 1];
      const row = periods.find((period) => period.contract_service_record_id === id);
      if (!row) return [{ affectedRows: 0 }, []];
      if (text.includes('separation_cause = COALESCE') || text.includes('CASE')) {
        // Renewal close: preserve first row as Original Contract.
        if (row.contract_service_record_id === Math.min(...periods.map((period) => period.contract_service_record_id))) {
          row.separation_cause = 'Original Contract';
        } else {
          row.separation_cause = 'Renewed';
        }
      } else if (text.includes('SET separation_cause = ?, date_to = ?')) {
        row.separation_cause = values[0];
        row.date_to = values[1];
      } else if (text.includes('SET separation_cause = ?')) {
        if (!String(row.separation_cause ?? '').trim()) row.separation_cause = values[0];
      }
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('INSERT INTO contract_service_record')) {
      periods.push({
        contract_service_record_id: nextPeriodId++,
        contract_employment_id: values[0],
        date_from: values[1],
        date_to: values[2],
        separation_cause: null,
        contract_employment_type_id: values[4],
      });
      return [{ affectedRows: 1, insertId: nextPeriodId - 1 }, []];
    }
    if (text.startsWith('UPDATE contract_employment SET')) {
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('UPDATE personnel')) {
      return [{ affectedRows: 1 }, []];
    }
    if (text.startsWith('INSERT INTO audit_log') || text.startsWith('INSERT INTO system_log')) {
      return [{ affectedRows: 1, insertId: 1 }, []];
    }

    return [{ affectedRows: 1, insertId: 1 }, []];
  },
};

const pool = {
  async getConnection() {
    return connection;
  },
  async query() {
    const sql = String(arguments[0] || '').replace(/\s+/g, ' ').trim();
    serviceRecordQuery = sql;
    return [[], []];
  },
};

Module._load = function loadWithRenewalStubs(request, parent, isMain) {
  if (parent?.filename === controllerPath) {
    if (request === '../config/db') return { pool };
    if (request === '../utils/logger') {
      return { createLogger: () => ({ info() {}, warn() {}, error() {}, debug() {} }), formatError: String };
    }
    if (request === '../utils/auditLogger') {
      return {
        MODULES: { contract: 'Contract of Service' },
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

const { updateContractDecision, getContractServiceRecords } = require('../controllers/employeeController');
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

async function decide(body, id = '5') {
  const res = mockRes();
  await updateContractDecision({ params: { id }, body, headers: {} }, res);
  return res;
}

const executed = (fragment) =>
  calls.filter(([kind, sql]) => kind === 'query' && sql.includes(fragment));

test('renewal closes the current period and inserts a NEW period', async () => {
  resetScenario();

  const res = await decide({
    action: 'renew',
    engagement_date: '2029-12-01',
    separation_date: '2030-11-30',
    employment_status_name: 'Job Order',
  });

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(periods.length, 2, 'a second contract period is inserted');

  const [closed, renewed] = periods;
  assert.equal(closed.date_from, '2028-11-11', 'original start date is preserved');
  assert.equal(closed.date_to, '2029-11-30', 'original end date is preserved');
   assert.equal(closed.separation_cause, 'Original Contract', 'first period stays permanently original');

  assert.equal(renewed.date_from, '2029-12-01');
  assert.equal(renewed.date_to, '2030-11-30');
  assert.equal(renewed.separation_cause, null);
  assert.equal(renewed.contract_employment_id, 88, 'new period links to the same bridge row');

  // The parent contract_information is never rewritten by a renewal.
  assert.equal(executed('UPDATE contract_information').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'commit'));
});

test('a repeated renewal appends another period instead of replacing one', async () => {
  resetScenario();

  const first = await decide({
    action: 'renew',
    engagement_date: '2029-12-01',
    separation_date: '2030-11-30',
    employment_status_name: 'Job Order',
  });
  assert.equal(first.statusCode, 200);

  const second = await decide({
    action: 'renew',
    engagement_date: '2030-12-01',
    separation_date: '2031-11-30',
    employment_status_name: 'Job Order',
  });
  assert.equal(second.statusCode, 200);

  assert.equal(periods.length, 3);
  assert.deepEqual(
    periods.map((p) => [p.date_from, p.date_to, p.separation_cause]),
    [
       ['2028-11-11', '2029-11-30', 'Original Contract'],
      ['2029-12-01', '2030-11-30', 'Renewed'],
      ['2030-12-01', '2031-11-30', null],
    ],
  );
});

test('re-submitting the stored dates is rejected and writes nothing', async () => {
  resetScenario();

  const res = await decide({
    action: 'renew',
    engagement_date: '2028-11-11',
    separation_date: '2029-11-30',
    employment_status_name: 'Job Order',
  });

  assert.equal(res.statusCode, 400);
  assert.equal(periods.length, 1, 'no new period is inserted');
  assert.equal(periods[0].separation_cause, null, 'the current period is not closed');
  assert.equal(executed('INSERT INTO contract_service_record').length, 0);
  assert.equal(executed('UPDATE contract_service_record').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'rollback'));
});

test('a renewal cannot overlap the current contract period', async () => {
  resetScenario();

  const res = await decide({
    action: 'renew',
    engagement_date: '2029-11-01',
    separation_date: '2030-11-30',
    employment_status_name: 'Job Order',
  });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.fields.engagement_date, /after the current contract end date/);
  assert.equal(periods.length, 1, 'no new period is inserted');
  assert.equal(executed('INSERT INTO contract_service_record').length, 0);
  assert.ok(calls.some(([kind]) => kind === 'rollback'));
});

test('do_not_renew closes the current period and creates NO new period', async () => {
  resetScenario();

  const res = await decide({ action: 'do_not_renew', separation_cause: 'Did Not Renew' });

  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(periods.length, 1, 'no new contract period is created');
  assert.equal(periods[0].separation_cause, 'Did Not Renew');
  assert.equal(periods[0].date_to, '2029-11-15', 'the effective date is stamped as the end');
  assert.equal(executed('INSERT INTO contract_service_record').length, 0);
  assert.equal(executed('UPDATE contract_information').length, 0);
  assert.equal(executed('UPDATE personnel').length, 1, 'the record is archived immediately');
});

test('contract records preserve saved separation reasons and do not mark separated rows current', async () => {
  resetScenario();
  const res = mockRes();
  await getContractServiceRecords({ params: { id: '5' } }, res);

  assert.match(serviceRecordQuery, /csr\.separation_cause/);
  assert.match(serviceRecordQuery, /p\.archived_at/);
  assert.match(serviceRecordQuery, /Current Contract/);
  assert.match(serviceRecordQuery, /Original Contract/);
});
