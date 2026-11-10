// Maintenance trigger is ops-only.
//
// POST /api/notifications/maintenance/trigger used to be callable by any
// signed-in user (no role system exists). It is now disabled unless the server
// sets MAINTENANCE_TRIGGER_TOKEN, and the caller must send the same value in
// the X-Maintenance-Token header. The token is not accepted from the query or
// body, so it cannot leak into access logs.
//
// The real router + token middleware run in a real Express app; the controller
// and maintenance service are stubbed so no emails/jobs run.
//
// Run with:  node tests/maintenanceTriggerGate.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const express = require('express');

const TOKEN = 'ops-token-9f2c';
const triggerCalls = [];

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../services/hrMaintenanceService') {
    return {
      runAllChecks: async (options) => {
        triggerCalls.push(options);
        return { status: 'completed' };
      },
    };
  }
  if (request === '../middleware/auth') {
    return {
      requireSession: (req, res, next) => {
        req.user = { id: 3, name: 'Maria Santos', email: 'maria@example.gov' };
        next();
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const notificationRoutes = require('../routes/notificationRoutes');
// Keep the patch active: the controller requires the maintenance service
// lazily inside the request handler. Restored in test.after.

const app = express();
app.use(express.json());
app.use('/api', notificationRoutes);

let server;
let baseUrl;
let savedToken;

test.before(async () => {
  savedToken = process.env.MAINTENANCE_TRIGGER_TOKEN;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  Module._load = originalLoad;
  await new Promise((resolve) => server.close(resolve));
  if (savedToken === undefined) delete process.env.MAINTENANCE_TRIGGER_TOKEN;
  else process.env.MAINTENANCE_TRIGGER_TOKEN = savedToken;
});

test.beforeEach(() => {
  triggerCalls.length = 0;
});

async function trigger({ headers = {}, query = '', body = undefined } = {}) {
  const response = await fetch(`${baseUrl}/api/notifications/maintenance/trigger${query}`, {
    method: 'POST',
    headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

test('disabled when MAINTENANCE_TRIGGER_TOKEN is not configured', async () => {
  delete process.env.MAINTENANCE_TRIGGER_TOKEN;

  const { status } = await trigger({ headers: { 'X-Maintenance-Token': TOKEN } });
  assert.equal(status, 404);
  assert.equal(triggerCalls.length, 0);
});

test('a missing header is rejected even when the token is configured', async () => {
  process.env.MAINTENANCE_TRIGGER_TOKEN = TOKEN;

  const { status } = await trigger();
  assert.equal(status, 404);
  assert.equal(triggerCalls.length, 0);
});

test('a wrong token is rejected', async () => {
  process.env.MAINTENANCE_TRIGGER_TOKEN = TOKEN;

  const { status } = await trigger({ headers: { 'X-Maintenance-Token': 'wrong-token-123' } });
  assert.equal(status, 404);
  assert.equal(triggerCalls.length, 0);
});

test('a token of a different length is rejected without throwing', async () => {
  process.env.MAINTENANCE_TRIGGER_TOKEN = TOKEN;

  const { status } = await trigger({ headers: { 'X-Maintenance-Token': `${TOKEN}-longer` } });
  assert.equal(status, 404);
  assert.equal(triggerCalls.length, 0);
});

test('the token is not accepted from the query string', async () => {
  process.env.MAINTENANCE_TRIGGER_TOKEN = TOKEN;

  const { status } = await trigger({ query: `?token=${encodeURIComponent(TOKEN)}` });
  assert.equal(status, 404);
  assert.equal(triggerCalls.length, 0);
});

test('the token is not accepted from the JSON body', async () => {
  process.env.MAINTENANCE_TRIGGER_TOKEN = TOKEN;

  const { status } = await trigger({ body: { token: TOKEN } });
  assert.equal(status, 404);
  assert.equal(triggerCalls.length, 0);
});

test('the matching header runs the sweep and records the session user', async () => {
  process.env.MAINTENANCE_TRIGGER_TOKEN = TOKEN;

  const { status, data } = await trigger({ headers: { 'X-Maintenance-Token': TOKEN } });
  assert.equal(status, 200);
  assert.equal(data.success, true);
  assert.equal(triggerCalls.length, 1);
  assert.equal(triggerCalls[0].triggeredBy, 'Maria Santos');
});
