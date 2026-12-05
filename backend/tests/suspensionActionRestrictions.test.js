// Suspension action restrictions at the backend trust boundary.
//
// Run with: node tests/suspensionActionRestrictions.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');

let activeSuspension = {
  suspension_start: '2000-01-01',
  suspension_end: null,
  status: 'ACTIVE',
  removed_at: null,
};
const writes = [];
const fakePool = {
  async getConnection() {
    return {
      query: (...args) => fakePool.query(...args),
      async beginTransaction() {},
      async rollback() {},
      release() {},
    };
  },
  async query(sql) {
    if (/FROM\s+personnel_suspension/i.test(sql)) {
      return [activeSuspension ? [activeSuspension] : []];
    }
    if (/UPDATE\s+personnel\s+SET\s+deleted_at/i.test(sql)) {
      writes.push('delete');
      return [{ affectedRows: 1 }];
    }
    if (/UPDATE\s+personnel\s+SET\s+archived_at/i.test(sql)) {
      writes.push('archive');
      return [{ affectedRows: 1 }];
    }
    if (/SELECT\s+first_name/i.test(sql)) {
      return [[{ first_name: 'Test', last_name: 'Employee', suffix_name: null }]];
    }
    if (/FROM\s+certificate_history/i.test(sql)) return [[]];
    if (/FROM\s+personnel/i.test(sql)) {
      return [[{
        personnel_id: 7,
        employee_name: 'Test Employee',
        first_name: 'Test',
        last_name: 'Employee',
        employment_type: 'Official',
        archived_at: null,
        trashed_at: null,
        deleted_at: null,
      }]];
    }
    if (/INSERT\s+INTO\s+certificate_history/i.test(sql)) {
      writes.push('certificate');
      return [{ insertId: 1 }];
    }
    return [[]];
  },
};

const fakeFileStore = {
  async saveStoredFile() {
    writes.push('certificate-file');
    return {
      storedName: 'test.pdf',
      fileSize: 12,
      sha256: 'a'.repeat(64),
      absolutePath: 'C:\\temp\\test.pdf',
    };
  },
  resolveStoredFile() { return null; },
  storedFileExists: async () => false,
  removeStoredFile: async () => {},
  removeStoredFileStrict: async () => {},
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../utils/recordFileStore') return fakeFileStore;
  return originalLoad.call(this, request, parent, isMain);
};

let employeeController;
let recordStateController;
let auditHistoryController;
let leaveController;
let suspensionGuard;
try {
  try {
    suspensionGuard = require('../utils/suspensionGuard');
  } catch {
    suspensionGuard = null;
  }
  employeeController = require('../controllers/employeeController');
  recordStateController = require('../controllers/recordStateController');
  auditHistoryController = require('../controllers/auditHistoryController');
  leaveController = require('../controllers/leaveController');
} finally {
  Module._load = originalLoad;
}

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test('active status requires a live record within its inclusive effective dates', () => {
  assert.equal(typeof suspensionGuard?.isActiveSuspension, 'function');
  if (typeof suspensionGuard?.isActiveSuspension !== 'function') return;

  const isActive = suspensionGuard.isActiveSuspension;
  assert.equal(
    isActive({ suspension_start: '2026-11-01', suspension_end: '2026-11-21', status: 'ACTIVE' }, '2026-11-21'),
    true,
  );
  assert.equal(
    isActive({ suspension_start: '2026-11-01', suspension_end: null, status: null, removed_at: null }, '2026-11-21'),
    true,
  );
  assert.equal(
    isActive({ suspension_start: '2026-11-22', suspension_end: null, status: 'ACTIVE' }, '2026-11-21'),
    false,
  );
  assert.equal(
    isActive({ suspension_start: '2026-11-01', suspension_end: '2026-11-20', status: 'ACTIVE' }, '2026-11-21'),
    false,
  );
  assert.equal(
    isActive({ suspension_start: '2026-11-01', suspension_end: null, status: 'SERVED' }, '2026-11-21'),
    false,
  );
  assert.equal(
    isActive({ suspension_start: '2026-11-01', suspension_end: null, status: 'LIFTED' }, '2026-11-21'),
    false,
  );
  assert.equal(
    isActive({ suspension_start: '2026-11-01', suspension_end: null, status: 'ACTIVE', removed_at: '2026-11-20' }, '2026-11-21'),
    false,
  );
});

test('active suspension blocks employee soft-delete before any write', async () => {
  writes.length = 0;
  const res = mockRes();

  await employeeController.deleteEmployee({ params: { id: '7' } }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /currently under suspension/i);
  assert.deepEqual(writes, []);
});

test('active suspension blocks archive before changing record state', async () => {
  writes.length = 0;
  const res = mockRes();

  await recordStateController.archiveEmployee({ params: { id: '7' } }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /currently under suspension/i);
  assert.deepEqual(writes, []);
});

test('active suspension blocks promotion and step writes', async () => {
  writes.length = 0;
  const res = mockRes();

  await employeeController.appendServiceRecord({
    params: { id: '7' },
    body: { dateFrom: '2026-01-01', step: 2 },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /under suspension/i);
  assert.deepEqual(writes, []);
});

test('active suspension allows personal information updates', async () => {
  writes.length = 0;
  const res = mockRes();

  await employeeController.updateEmployee({
    params: { id: '7' },
    body: {},
  }, res);

  // Personal/contact/profile (dateless) writes are not blocked by suspension.
  assert.notEqual(res.statusCode, 409);
});

test('active suspension blocks historical service-record additions that overlap the window', async () => {
  writes.length = 0;
  const res = mockRes();

  await employeeController.addPreviousServiceRecord({
    params: { id: '7' },
    body: { records: [{ dateFrom: '2000-01-01', dateTo: null }] },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /under suspension/i);
  assert.deepEqual(writes, []);
});

test('active suspension blocks service-record corrections', async () => {
  writes.length = 0;
  const res = mockRes();

  await employeeController.updateServiceRecord({
    params: { id: '7', srId: '11' },
    body: {},
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /under suspension/i);
  assert.deepEqual(writes, []);
});

test('active suspension blocks service-record voids', async () => {
  writes.length = 0;
  const res = mockRes();

  await employeeController.voidServiceRecord({
    params: { id: '7', srId: '11' },
    body: { reason: 'Correcting a test record' },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /under suspension/i);
  assert.deepEqual(writes, []);
});

test('active suspension blocks separation-detail removal', async () => {
  writes.length = 0;
  const res = mockRes();

  await employeeController.removeServiceRecordSeparation({
    params: { id: '7' },
    body: {},
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /under suspension/i);
  assert.deepEqual(writes, []);
});

test('active suspension blocks leave ledger create, edit, and delete', async () => {
  const actions = [
    (res) => leaveController.createLeaveLedgerEntry({
      params: { id: '7' },
      body: {},
    }, res),
    (res) => leaveController.updateLeaveLedgerEntry({
      params: { id: '7', entryId: '11' },
      body: {},
    }, res),
    (res) => leaveController.deleteLeaveLedgerEntry({
      params: { id: '7', entryId: '11' },
      body: {},
    }, res),
  ];

  writes.length = 0;
  for (const action of actions) {
    const res = mockRes();
    await action(res);
    assert.equal(res.statusCode, 409);
    assert.match(res.body.error, /under suspension/i);
  }
  assert.deepEqual(writes, []);
});

test('active suspension blocks certificate persistence before file creation', async () => {
  writes.length = 0;
  const res = mockRes();

  await auditHistoryController.createCertificate({
    params: { id: '7' },
    body: {
      certificateType: 'Certificate of Employment',
      fileBase64: Buffer.from('%PDF-1.4 test').toString('base64'),
      fileName: 'test.pdf',
      requestKey: 'suspended-employee',
    },
    user: { name: 'Test User' },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.error, /currently under suspension/i);
  assert.deepEqual(writes, []);
});

test('employee without a suspension record keeps normal profile actions', async () => {
  activeSuspension = null;
  writes.length = 0;
  const res = mockRes();

  await employeeController.deleteEmployee({ params: { id: '7' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(writes, ['delete']);
  activeSuspension = {
    suspension_start: '2000-01-01',
    suspension_end: null,
    status: 'ACTIVE',
    removed_at: null,
  };
});
