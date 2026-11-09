// Notification pagination clamping.
//
// GET /api/notifications and /api/notifications/archived used to pass
// parseInt(req.query.limit) straight into LIMIT/OFFSET: a negative value was a
// MySQL syntax error (500) and a huge value allowed an expensive scan. The
// controller now clamps limit to 1..200 and offset to >= 0 (defaults 100/0).
//
// The real router/controller run in a real Express app; the notification
// service is stubbed so the test captures the options it receives without a
// database.
//
// Run with:  node tests/notificationPagination.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const express = require('express');

const listCalls = [];

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../utils/notificationService') {
    return {
      getNotifications: async (options) => {
        listCalls.push({ list: 'active', ...options });
        return [];
      },
      getArchivedNotifications: async (options) => {
        listCalls.push({ list: 'archived', ...options });
        return [];
      },
      getNotificationCounts: async () => ({ unread: 0, archived: 0 }),
      ensureUserNotification: async () => true,
      markAsRead: async () => {},
      markAsUnread: async () => {},
      archiveNotification: async () => {},
      restoreNotification: async () => {},
      markAllAsRead: async () => {},
    };
  }
  if (request === '../middleware/auth') {
    return { requireSession: (req, res, next) => { req.user = { id: 7 }; next(); } };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const notificationRoutes = require('../routes/notificationRoutes');
Module._load = originalLoad;

const app = express();
app.use('/api', notificationRoutes);

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function getNotifications(query) {
  listCalls.length = 0;
  const response = await fetch(`${baseUrl}/api/notifications${query}`);
  assert.equal(response.status, 200);
  await response.json();
  const call = listCalls.find((entry) => entry.list === 'active');
  assert.ok(call, 'the active notification list was queried');
  return call;
}

test('a huge limit is capped at 200', async () => {
  const call = await getNotifications('?limit=999999');
  assert.equal(call.limit, 200);
  assert.equal(call.offset, 0);
});

test('a negative limit is raised to 1', async () => {
  const call = await getNotifications('?limit=-5');
  assert.equal(call.limit, 1);
});

test('a zero limit is raised to 1', async () => {
  const call = await getNotifications('?limit=0');
  assert.equal(call.limit, 1);
});

test('a negative offset becomes 0', async () => {
  const call = await getNotifications('?limit=25&offset=-40');
  assert.equal(call.limit, 25);
  assert.equal(call.offset, 0);
});

test('non-numeric values fall back to the defaults', async () => {
  const call = await getNotifications('?limit=abc&offset=xyz');
  assert.equal(call.limit, 100);
  assert.equal(call.offset, 0);
});

test('fractional values fall back to the defaults', async () => {
  const call = await getNotifications('?limit=10.5&offset=2.9');
  assert.equal(call.limit, 100);
  assert.equal(call.offset, 0);
});

test('valid pagination is passed through unchanged', async () => {
  const call = await getNotifications('?limit=50&offset=75');
  assert.equal(call.limit, 50);
  assert.equal(call.offset, 75);
});

test('the archived list uses the same clamp', async () => {
  listCalls.length = 0;
  const response = await fetch(`${baseUrl}/api/notifications/archived?limit=1000&offset=-1`);
  assert.equal(response.status, 200);
  await response.json();

  const call = listCalls.find((entry) => entry.list === 'archived');
  assert.ok(call, 'the archived notification list was queried');
  assert.equal(call.limit, 200);
  assert.equal(call.offset, 0);
});
