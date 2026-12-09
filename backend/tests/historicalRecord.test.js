const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/recordStateController.js');
const originalLoad = Module._load;

let employeeRows = [];
let auditRows = [];
let auditQueries = [];
let plantillaRows = [];
let occupantRows = [];
let currentOccupant = null;
let connectionCalls = [];
let restoreRecord = null;

const pool = {
  async query(sql, values = []) {
    const text = String(sql);
    if (text.includes('FROM audit_log')) {
      auditQueries.push({ sql: text, values });
      return [auditRows, []];
    }
    if (text.includes('FROM plantilla_information')) return [plantillaRows, []];
    if (text.includes('FROM official_employment occ_oe')) return [occupantRows, []];
    if (text.includes('FROM personnel p')) return [employeeRows, []];
    return [[], []];
  },
  async getConnection() {
    return connection;
  },
};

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
    const text = String(sql);
    connectionCalls.push(['query', text, values]);
    if (text.includes('FROM personnel p')) return [restoreRecord ? [restoreRecord] : [], []];
    return [{ affectedRows: 1 }, []];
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
    if (request === './employeeController') {
      return { contractQuery: '', currentServiceRecordJoin: '' };
    }
    if (request === '../utils/plantillaGuard') {
      return {
        findPlantillaOccupant: async () => currentOccupant,
        plantillaConflictMessage: (row, name) =>
          `Plantilla ${row.item_number} is occupied by ${name}`,
      };
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

const {
  getEmployeeHistoricalRecord,
  restoreEmployee,
} = require('../controllers/recordStateController');

Module._load = originalLoad;

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      this.headersSent = true;
      return this;
    },
  };
}

function trashedRecord(overrides = {}) {
  return {
    personnel_id: 77,
    full_name: 'Dela Cruz Juan',
    employment_type: 'Official',
    archived_at: null,
    trashed_at: '2026-10-20T08:00:00.000Z',
    deleted_at: '2026-10-20T08:00:00.000Z',
    official_employment_id: 12,
    plantilla_id: 300,
    step: 2,
    item_number: '107',
    plantilla_year: 2017,
    salary_grade: 11,
    position_code: 'SVTDO',
    position_title: 'Administrative Officer I',
    operating_unit_name: 'Human Resource Division',
    place_name: 'Central Office',
    ...overrides,
  };
}

test('the banner credits automatic archive paths too, and binds the state timestamp', async () => {
  employeeRows = [
    trashedRecord({
      trashed_at: null,
      deleted_at: null,
      archived_at: '2026-08-27T00:00:00.000Z',
    }),
  ];
  auditRows = [
    {
      performed_by: 'System (automatic)',
      action: 'automatically archived due to mandatory retirement',
      created_at: '2026-08-27T00:00:00.000Z',
    },
  ];
  auditQueries = [];
  plantillaRows = [];
  occupantRows = [];

  const res = mockRes();
  await getEmployeeHistoricalRecord({ params: { id: '77' } }, res);

  assert.equal(res.body.state, 'archived');
  assert.equal(res.body.state_actor, 'System (automatic)');

  // Every path that can leave a record archived/trashed must be matched, and
  // the lookup is anchored to that record's own state timestamp so an older
  // event cannot be credited to a newer one.
  const { sql, values } = auditQueries[0];
  assert.ok(values.includes('automatically archived due to mandatory retirement'));
  assert.ok(values.includes('automatically separated expired contract (Did Not Renew)'));
  assert.ok(values.includes('archived employee record'));
  assert.match(sql, /TIMESTAMPDIFF\(SECOND, created_at, \?\)/);
  assert.ok(values.some((value) => String(value).includes('2026-08-27')));
});

test('historical view reports an occupied former plantilla item with the occupant', async () => {
  employeeRows = [trashedRecord()];
  auditRows = [{ performed_by: 'maria@example.com', action: 'moved employee to trash bin', created_at: '2026-10-20T08:00:00.000Z' }];
  plantillaRows = [{ plantilla_id: 300 }];
  occupantRows = [{ personnel_id: 88, full_name: 'Reyes Ana' }];

  const res = mockRes();
  await getEmployeeHistoricalRecord({ params: { id: '77' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.state, 'trashed');
  assert.equal(res.body.state_actor, 'maria@example.com');
  assert.equal(res.body.plantilla.status, 'occupied');
  assert.equal(res.body.plantilla.occupant.full_name, 'Reyes Ana');
  assert.ok(res.body.warnings.some((warning) => warning.includes('currently held')));

  const statusRow = res.body.comparison.find((row) => row.key === 'plantilla_status');
  assert.equal(statusRow.indicator, 'occupied');
  const occupantRow = res.body.comparison.find((row) => row.key === 'occupant');
  assert.equal(occupantRow.current, 'Reyes Ana');
});

test('a vacant item is only reported vacant when the plantilla row still exists', async () => {
  employeeRows = [trashedRecord()];
  auditRows = [];
  plantillaRows = [{ plantilla_id: 300 }];
  occupantRows = [];

  const res = mockRes();
  await getEmployeeHistoricalRecord({ params: { id: '77' } }, res);

  assert.equal(res.body.plantilla.status, 'vacant');
  assert.equal(res.body.plantilla.occupant, null);
  const occupantRow = res.body.comparison.find((row) => row.key === 'occupant');
  assert.equal(occupantRow.current, 'No active occupant recorded');
});

test('a missing plantilla row is reported as unavailable, never vacant', async () => {
  employeeRows = [trashedRecord()];
  auditRows = [];
  plantillaRows = [];
  occupantRows = [];

  const res = mockRes();
  await getEmployeeHistoricalRecord({ params: { id: '77' } }, res);

  assert.equal(res.body.plantilla.status, 'unavailable');
  assert.equal(res.body.historical.position_title, null);
  assert.equal(res.body.historical.plantilla_item_no, null);
  const positionRow = res.body.comparison.find((row) => row.key === 'position_title');
  assert.equal(positionRow.historical, 'Historical information unavailable.');
  assert.equal(positionRow.indicator, 'no_longer_available');
});

test('COS personnel without an official assignment do not get a plantilla conflict', async () => {
  employeeRows = [
    trashedRecord({
      employment_type: 'Contract',
      official_employment_id: null,
      plantilla_id: null,
      item_number: null,
      position_title: null,
      operating_unit_name: null,
    }),
  ];
  auditRows = [];
  plantillaRows = [];
  occupantRows = [];

  const res = mockRes();
  await getEmployeeHistoricalRecord({ params: { id: '77' } }, res);

  assert.equal(res.body.plantilla.status, 'not_applicable');
  assert.equal(res.body.warnings.length, 0);
});

test('restore blocks a record whose classification contradicts its plantilla assignment', async () => {
  restoreRecord = {
    personnel_id: 77,
    employment_type: 'Contract',
    full_name: 'Dela Cruz Juan',
    plantilla_id: 300,
    item_number: '107',
    plantilla_year: 2017,
    position_code: 'SVTDO',
    position_title: 'Administrative Officer I',
  };
  currentOccupant = null;
  connectionCalls = [];

  const res = mockRes();
  await restoreEmployee({ params: { id: '77' }, query: { from: 'trash' }, headers: {} }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.conflict.review, true);
  assert.ok(connectionCalls.some(([kind]) => kind === 'rollback'));
  assert.ok(!connectionCalls.some(([kind]) => kind === 'commit'));
});

test('restore blocks an official record whose plantilla item is now occupied', async () => {
  restoreRecord = {
    personnel_id: 77,
    employment_type: 'Official',
    full_name: 'Dela Cruz Juan',
    plantilla_id: 300,
    item_number: '107',
    plantilla_year: 2017,
    position_code: 'SVTDO',
    position_title: 'Administrative Officer I',
  };
  currentOccupant = { personnel_id: 88, full_name: 'Reyes Ana' };
  connectionCalls = [];

  const res = mockRes();
  await restoreEmployee({ params: { id: '77' }, query: { from: 'archive' }, headers: {} }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.conflict.occupant_name, 'Reyes Ana');
  assert.ok(connectionCalls.some(([kind]) => kind === 'rollback'));
  assert.ok(!connectionCalls.some(([kind]) => kind === 'commit'));
});

test('restore still succeeds for a vacant, consistent official record', async () => {
  restoreRecord = {
    personnel_id: 77,
    employment_type: 'Official',
    full_name: 'Dela Cruz Juan',
    plantilla_id: 300,
    item_number: '107',
    plantilla_year: 2017,
    position_code: 'SVTDO',
    position_title: 'Administrative Officer I',
  };
  currentOccupant = null;
  connectionCalls = [];

  const res = mockRes();
  await restoreEmployee({ params: { id: '77' }, query: { from: 'archive' }, headers: {} }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(connectionCalls.some(([kind]) => kind === 'commit'));
});
