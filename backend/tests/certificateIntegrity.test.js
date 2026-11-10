// Certificate history/file integrity.
//
// Four defects fixed together:
//   1. deleteCertificate unlinked the PDF before the DB transaction, so a failed
//      delete left a row without its document.
//   2. clearEmployeeCertificates unlinked files inside the transaction, so a
//      rollback restored rows whose documents were already gone.
//   3. certificateByRequestKey matched request_key alone, so a replayed key
//      returned another employee's certificate record.
//   4. stored names sanitised the idempotency key, so keys differing only in
//      punctuation collided and overwrote each other's file.
//
// The controller runs with a stubbed pool and file store; the pure naming
// helper is tested against the real module.
//
// Run with:  node tests/certificateIntegrity.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const bcrypt = require('bcryptjs');

const PASSWORD = 'CurrentPass1!';

// ── 4. Stored-name derivation (real module, no filesystem writes) ─────────
const {
  storedNameFor,
} = require('../utils/recordFileStore');

test('distinct request keys can no longer collide into one stored file', () => {
  const a = storedNameFor({ requestKey: 'coe-ab-12', extension: '.pdf' });
  const b = storedNameFor({ requestKey: 'coeab12', extension: '.pdf' });

  assert.notEqual(a, b);
  assert.match(a, /^[0-9a-f]{40}\.pdf$/);
});

test('the same key still maps to the same file (retries stay idempotent)', () => {
  assert.equal(
    storedNameFor({ requestKey: 'employee-5:abc', extension: '.pdf' }),
    storedNameFor({ requestKey: 'employee-5:abc', extension: '.pdf' }),
  );
});

test('the extension allow-list is still enforced', () => {
  assert.throws(() => storedNameFor({ requestKey: 'k', extension: '.exe' }), /Unsupported file extension/);
});

// ── Controller with stubbed pool + file store ─────────────────────────────

let events = [];
let state;
let queries;
let failUnlink;

const fakeStore = {
  saveStoredFile: async () => {
    events.push('save');
    return { storedName: 'fake.pdf', fileSize: 10, sha256: 'a'.repeat(64), absolutePath: '/fake/fake.pdf' };
  },
  resolveStoredFile: (kind, name) => (name ? `/fake/${name}` : null),
  storedFileExists: async () => true,
  removeStoredFile: async () => { events.push('unlink-soft'); },
  removeStoredFileStrict: async () => {
    if (failUnlink) throw new Error('EPERM: cannot unlink');
    events.push('unlink');
  },
};

function fakeConnection() {
  return {
    async beginTransaction() { events.push('begin'); },
    async query(sql) {
      events.push(sql.includes('DELETE FROM certificate_history') ? 'delete' : 'audit');
    },
    async commit() {
      events.push('commit');
      if (state.failCommit) throw new Error('commit failed');
    },
    async rollback() { events.push('rollback'); },
    release() { events.push('release'); },
  };
}

const fakePool = {
  async query(sql, params = []) {
    queries.push({ sql, params });

    if (sql.includes('FROM certificate_history WHERE request_key = ?')) {
      return [state.lookup.shift() || []];
    }
    if (sql.includes('FROM certificate_history WHERE certificate_id = ?')) {
      if (state.createdRow && Number(params[0]) === 9) return [[state.createdRow]];
      return [state.certificateRows.filter((row) => row.certificate_id === Number(params[0]))];
    }
    if (sql.includes('SELECT certificate_id, stored_name FROM certificate_history')) {
      return [state.clearRows];
    }
    if (sql.includes('FROM personnel')) {
      return [state.employee ? [state.employee] : []];
    }
    if (sql.includes('INSERT INTO certificate_history')) {
      if (state.insertError) throw state.insertError;
      return [{ insertId: 9 }];
    }
    return [[]];
  },
  async getConnection() { return fakeConnection(); },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../utils/recordFileStore') return fakeStore;
  return originalLoad.call(this, request, parent, isMain);
};
const controller = require('../controllers/auditHistoryController');
Module._load = originalLoad;

function reset(overrides = {}) {
  events = [];
  queries = [];
  failUnlink = false;
  state = {
    lookup: [],
    certificateRows: [],
    clearRows: [],
    employee: { personnel_id: 5, employee_name: 'Maria Santos' },
    createdRow: {
      certificate_id: 9,
      personnel_id: 5,
      employee_name: 'Maria Santos',
      certificate_type: 'Certificate of Employment',
      reference_number: 'COE-1',
      generated_by: 'Maria Santos',
      generated_at: new Date(),
      file_format: 'PDF',
      file_name: 'coe.pdf',
      file_size: 10,
      metadata: null,
    },
    ...overrides,
  };
}

function fakeReq(body = {}, params = {}, user = { id: 7, email: 'hr@dotr.gov.ph', password_hash: bcrypt.hashSync(PASSWORD, 4) }) {
  return { body, params, user };
}

function fakeRes() {
  const out = { statusCode: 200, body: null };
  return {
    status(code) { out.statusCode = code; return this; },
    json(payload) { out.body = payload; return this; },
    out,
  };
}

function eventIndex(name) { return events.indexOf(name); }

// 1. Single delete: DB first, file second.
test('deleting a certificate commits the row deletion before unlinking the file', async () => {
  reset({
    certificateRows: [{
      certificate_id: 5, stored_name: 'doc.pdf', reference_number: 'COE-5', personnel_id: 5,
    }],
  });
  const res = fakeRes();

  await controller.deleteCertificate(fakeReq({ password: PASSWORD }, { certificateId: '5' }), res);

  assert.equal(res.out.statusCode, 200);
  assert.ok(eventIndex('commit') >= 0);
  assert.ok(eventIndex('unlink') > eventIndex('commit'), 'file removal must follow the commit');
});

test('a failed file unlink still succeeds because the row is already deleted', async () => {
  reset({ certificateRows: [{ certificate_id: 5, stored_name: 'doc.pdf', reference_number: 'COE-5' }] });
  failUnlink = true;
  const res = fakeRes();

  await controller.deleteCertificate(fakeReq({ password: PASSWORD }, { certificateId: '5' }), res);

  assert.equal(res.out.statusCode, 200);
  assert.equal(eventIndex('rollback'), -1);
});

test('a failed delete transaction never removes the document', async () => {
  reset({
    certificateRows: [{ certificate_id: 5, stored_name: 'doc.pdf', reference_number: 'COE-5' }],
    failCommit: true,
  });
  const res = fakeRes();

  await controller.deleteCertificate(fakeReq({ password: PASSWORD }, { certificateId: '5' }), res);

  assert.equal(res.out.statusCode, 500);
  assert.equal(eventIndex('rollback') >= 0, true);
  assert.equal(eventIndex('unlink'), -1, 'the file must survive a rolled-back delete');
});

// 2. Clear history: files removed after the commit, not inside the transaction.
test('clearing history commits all row deletions before removing any file', async () => {
  reset({
    clearRows: [
      { certificate_id: 1, stored_name: 'a.pdf' },
      { certificate_id: 2, stored_name: 'b.pdf' },
    ],
  });
  const res = fakeRes();

  await controller.clearEmployeeCertificates(
    fakeReq({ confirmation: 'DELETE', password: PASSWORD }, { id: '5' }),
    res,
  );

  assert.equal(res.out.statusCode, 200);
  const commit = eventIndex('commit');
  const unlinks = events.reduce((acc, event, i) => (event === 'unlink' ? [...acc, i] : acc), []);
  assert.equal(unlinks.length, 2);
  assert.ok(unlinks.every((i) => i > commit));
});

// 3. Idempotency lookups are scoped to the employee.
test('the idempotency lookup is scoped to the employee', async () => {
  reset({ lookup: [[]] });
  const res = fakeRes();

  await controller.createCertificate(
    fakeReq({
      certificateType: 'Certificate of Employment',
      requestKey: 'key-1',
      fileBase64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
      fileName: 'coe.pdf',
    }, { id: '5' }),
    res,
  );

  assert.equal(res.out.statusCode, 201);
  const lookup = queries.find((q) => q.sql.includes('request_key = ?'));
  assert.match(lookup.sql, /personnel_id = \?/);
  assert.deepEqual(lookup.params, ['key-1', 5]);
});

test('a key owned by another employee is a conflict, never their record', async () => {
  reset({
    lookup: [[], []], // no record for THIS employee, before and after the duplicate
    insertError: Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' }),
  });
  const res = fakeRes();

  await controller.createCertificate(
    fakeReq({
      certificateType: 'Certificate of Employment',
      requestKey: 'stolen-key',
      fileBase64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
      fileName: 'coe.pdf',
    }, { id: '5' }),
    res,
  );

  assert.equal(res.out.statusCode, 409);
  assert.equal(res.out.body.code, 'REQUEST_KEY_CONFLICT');
  assert.equal(res.out.body.certificate, undefined);
  assert.equal(events.includes('unlink-soft'), true, 'the just-written file is cleaned up');
});

test('a duplicate key for the same employee still returns the original record', async () => {
  reset({
    lookup: [
      [{
        certificate_id: 9, personnel_id: 5, employee_name: 'Maria Santos',
        certificate_type: 'Certificate of Employment', reference_number: 'COE-9',
        generated_by: 'Maria Santos', generated_at: new Date(), file_format: 'PDF',
        file_name: 'coe.pdf', file_size: 10, metadata: null,
      }],
    ],
  });
  const res = fakeRes();

  await controller.createCertificate(
    fakeReq({
      certificateType: 'Certificate of Employment',
      requestKey: 'key-1',
      fileBase64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
      fileName: 'coe.pdf',
    }, { id: '5' }),
    res,
  );

  assert.equal(res.out.statusCode, 200);
  assert.equal(res.out.body.duplicate, true);
  assert.equal(events.includes('unlink-soft'), false);
});
