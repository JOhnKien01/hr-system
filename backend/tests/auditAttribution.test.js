// Audit attribution cannot be chosen by the client.
//
// Audit rows used to fall back to the caller-supplied X-Actor header, and
// POST /system-logs accepted any action. Any signed-in caller could therefore
// attribute their changes to a coworker or insert forged history entries.
// Attribution now comes only from req.user, and client-reported events must be
// on a server-side allow-list.
//
// Run with:  node tests/auditAttribution.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const express = require('express');

const { resolveAuditActor } = require('../utils/auditActor');

test('resolveAuditActor prefers the session name, then first/last, then email', () => {
  assert.equal(resolveAuditActor({ name: 'Maria Santos', email: 'maria@dotr.gov.ph' }), 'Maria Santos');
  assert.equal(
    resolveAuditActor({ first_name: 'Jose', last_name: 'Rizal', email: 'jose@dotr.gov.ph' }),
    'Jose Rizal',
  );
  assert.equal(resolveAuditActor({ email: 'hr@dotr.gov.ph' }), 'hr@dotr.gov.ph');
  assert.equal(resolveAuditActor(null), 'System');
  assert.equal(resolveAuditActor({ name: 'x'.repeat(200) }).length, 150);
});

// ── Route: POST /system-logs ───────────────────────────────────────────────

let inserts = [];

const fakePool = {
  async query(sql, params = []) {
    if (sql.startsWith('INSERT INTO system_log')) {
      inserts.push(params);
      return [{ insertId: 1 }];
    }
    return [[]];
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../middleware/auth') {
    return { requireSession: (req, res, next) => { req.user = { id: 7, name: 'Maria Santos' }; next(); } };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const activityLogRoutes = require('../routes/activityLogRoutes');
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use('/api', activityLogRoutes);

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function postSystemLog(payload, actorHeader = 'Attacker') {
  const response = await fetch(`${baseUrl}/api/system-logs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Actor': actorHeader },
    body: JSON.stringify(payload),
  });
  return { status: response.status, data: await response.json() };
}

test('an arbitrary action cannot be written to system_log', async () => {
  inserts = [];

  const { status } = await postSystemLog({ action: 'certificate history cleared' });

  assert.equal(status, 400);
  assert.equal(inserts.length, 0);
});

test('an allow-listed event is attributed to the session, not X-Actor', async () => {
  inserts = [];

  const { status } = await postSystemLog({ action: 'user logged in', description: 'Signed in.' });

  assert.equal(status, 201);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0][0], 'Maria Santos');
  assert.equal(inserts[0][1], 'user logged in');
});

test('the allow-list is case-insensitive but stores the reported text', async () => {
  inserts = [];

  const { status } = await postSystemLog({ action: 'User Logged In' });

  assert.equal(status, 201);
  assert.equal(inserts[0][1], 'User Logged In');
});
