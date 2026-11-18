// Regression: the Trash Bin lists used to require `deleted_at IS NULL` while
// every trash action also sets `deleted_at`, so a freshly trashed record
// matched neither the bin nor the active list and silently disappeared.
// The lists must use the same trashed-state rule the trash/restore write path
// uses: trashed_at (or a legacy deleted_at-only row), never archived.
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const test = require('node:test');

const controllerPath = path.resolve(__dirname, '../controllers/recordStateController.js');
const originalLoad = Module._load;

const capturedSql = [];

const pool = {
  async query(sql, values = []) {
    capturedSql.push({ sql, values });
    if (sql.includes('COUNT(*) AS total')) return [[{ total: 0 }], []];
    return [[], []];
  },
};

Module._load = function loadWithRecordStateStubs(request, parent, isMain) {
  if (parent?.filename === controllerPath) {
    if (request === '../config/db') return { pool };
    if (request === '../utils/logger') {
      return { createLogger: () => ({ info() {}, warn() {}, error() {} }), formatError: String };
    }
    if (request === '../utils/auditLogger') {
      return { MODULES: {}, shortName: (name) => name, logEmployeeEvent() {}, logSystemEvent() {} };
    }
    if (request === './employeeController') return { contractQuery: '', currentServiceRecordJoin: '' };
    if (request === '../utils/plantillaGuard') {
      return { findPlantillaOccupant() {}, plantillaConflictMessage() {} };
    }
    if (request === '../utils/personnelArchive') return { archivePersonnelRecord() {} };
    if (request === '../utils/auditActor') return { resolveAuditActor: () => null };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { getTrashedEmployees, getTrashedContracts } = require('../controllers/recordStateController');
Module._load = originalLoad;

function mockRes() {
  return {
    statusCode: 200,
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

const TRASHED_STATE = /\(p\.trashed_at IS NOT NULL OR p\.deleted_at IS NOT NULL\) AND p\.archived_at IS NULL/;

for (const [label, handler] of [
  ['employees', getTrashedEmployees],
  ['contracts', getTrashedContracts],
]) {
  test(`trashed ${label} list uses the trashed-state rule, not a deleted_at IS NULL filter`, async () => {
    capturedSql.length = 0;
    const res = mockRes();

    await handler({ query: { limit: '50', offset: '0' } }, res);

    assert.equal(res.statusCode, 200);
    const listQuery = capturedSql.find(({ sql }) => sql.includes('LIMIT ? OFFSET ?'));
    assert.ok(listQuery, 'list query was issued');
    assert.match(listQuery.sql, TRASHED_STATE);
    assert.ok(
      !listQuery.sql.includes('p.deleted_at IS NULL'),
      'a trashed row also carries deleted_at, so the list cannot require it to be NULL',
    );

    const countQuery = capturedSql.find(({ sql }) => sql.includes('COUNT(*) AS total'));
    assert.ok(countQuery, 'count query was issued');
    assert.match(countQuery.sql, TRASHED_STATE);
  });
}
