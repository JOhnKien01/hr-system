const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const Module = require('node:module');
const cookieSignature = require('cookie-signature');
const { WebSocket } = require('ws');

process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'realtime-test-secret';

// Stub only the modules the hub needs. No DB, no env files, no network deps.
const SESSION_USERS = { 'session-91': 91, 'session-92': 92 };
const fakePool = {
  async query(sql, params = []) {
    if (sql.includes('FROM hris_sessions') && sql.includes('data')) {
      const userId = SESSION_USERS[params[0]];
      if (!userId) return [[]];
      return [[{ data: JSON.stringify({ passport: { user: userId } }) }]];
    }
    if (sql.includes('FROM users') && sql.includes('role')) {
      return [[{ id: Number(params[0]) || 91, status: 'active', role: 'user' }]];
    }
    if (sql.includes('FROM users')) return [[{ status: 'active' }]];
    if (sql.includes('FROM hris_sessions')) return [[{ 1: 1 }]];
    return [[]];
  },
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (parent && parent.filename && parent.filename.endsWith('realtime.js')) {
    if (request === '../config/db') return { pool: fakePool };
    if (request === './sessionStore') return { STORE_TABLE: 'hris_sessions' };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const realtime = require('../utils/realtime');
Module._load = originalLoad;

const SECRET = process.env.SESSION_SECRET;
const signedCookie = `connect.sid=s%3A${encodeURIComponent(cookieSignature.sign('session-91', SECRET))}`;
const signedCookie92 = `connect.sid=s%3A${encodeURIComponent(cookieSignature.sign('session-92', SECRET))}`;
const opts = { headers: { Cookie: signedCookie, Origin: 'http://localhost:5173' } };
const opts92 = { headers: { Cookie: signedCookie92, Origin: 'http://localhost:5173' } };

function nextMessage(ws, timeout = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no message received')), timeout);
    ws.once('message', (raw) => { clearTimeout(timer); resolve(JSON.parse(raw.toString())); });
  });
}
function opened(ws) {
  return new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
}

test('buildEvent has the agreed shape and never copies sensitive fields', () => {
  const event = realtime.buildEvent(
    'employee.updated',
    { id: 42, salary: 99999, password: 'x', sss: '1', payload: { nested: true } },
    { now: () => '2026-11-19T00:00:00.000Z', eventId: 'fixed-id' },
  );
  assert.deepEqual(event, {
    type: 'employee.updated',
    payload: { id: 42 },
    timestamp: '2026-11-19T00:00:00.000Z',
    eventId: 'fixed-id',
  });
  assert.notEqual(realtime.buildEvent('employee.updated', { id: 1 }).eventId,
    realtime.buildEvent('employee.updated', { id: 1 }).eventId);
});

test('session cookie parsing requires a valid signed express-session cookie', () => {
  assert.equal(realtime.readCookie('a=1; connect.sid=s%3Aabc; b=2', 'connect.sid'), 's:abc');
  assert.equal(realtime.sessionIdFromCookie(signedCookie, SECRET), 'session-91');
  assert.ok(!realtime.sessionIdFromCookie('connect.sid=s%3Atampered.sig', SECRET));
  assert.equal(realtime.sessionIdFromCookie('connect.sid=session-91', SECRET), null);
});

test('subscriptions can only narrow the server-approved channel set', () => {
  assert.deepEqual(realtime.sanitizeChannels(['notifications']), ['notifications']);
  assert.deepEqual(realtime.sanitizeChannels(['employees', 'employees']), ['employees']);
  assert.deepEqual(realtime.sanitizeChannels(['drop_tables']), [...realtime.ALL_CHANNELS]);
  assert.ok(realtime.ALL_CHANNELS.every((c) => Object.values(realtime.EVENT_CHANNELS).includes(c)));
});

test('publish before a hub is attached is a harmless no-op', () => {
  assert.equal(realtime.publish('employee.updated', { id: 1 }), 0);
  assert.equal(realtime.getSessionConnectionState('session-91'), 'unknown', 'no hub means inspectable state is unknown');
});

test('every required event type is registered, with no ad-hoc types accepted', () => {
  for (const type of [
    'employee.created', 'employee.updated', 'employee.deleted',
    'leave.created', 'leave.updated', 'leave.status_changed',
    'client.created', 'client.updated', 'client.deleted',
    'notification.created', 'account.permissions_changed',
  ]) assert.ok(realtime.EVENT_CHANNELS[type], type);
  assert.equal(realtime.canReceiveEvent({ userId: 91, status: 'active' }, { type: 'drop_tables' }), false);
  assert.equal(realtime.canReceiveEvent({ userId: 91, status: 'inactive' }, { type: 'employee.updated' }), false);
});

test('integrations broadcast only after commit, never inside rollback paths', () => {
  const root = path.resolve(__dirname, '..');
  for (const [file, marker] of [
    ['controllers/employeeController.js', "publish('employee.created'"],
    ['controllers/employeeController.js', "publish('employee.updated'"],
    ['controllers/employeeController.js', "publish('employee.deleted'"],
    ['controllers/leaveController.js', "publish('leave.created'"],
    ['controllers/leaveController.js', "publish('leave.updated'"],
    ['controllers/recordStateController.js', "publish('employee.deleted'"],
    ['utils/notificationService.js', "publish('notification.created'"],
  ]) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    const at = src.indexOf(marker);
    assert.ok(at >= 0, `${marker} missing from ${file}`);
    const before = src.slice(0, at);
    const success = Math.max(
      before.lastIndexOf('commit()'),
      before.lastIndexOf('affectedRows'),
      before.lastIndexOf('INSERT INTO notifications'),
    );
    assert.ok(success >= 0, `${marker} in ${file} is not on a success path`);
    assert.ok(success > before.lastIndexOf('rollback()'), `${marker} in ${file} follows a rollback`);
  }
});

test('integration: one hub authenticates, broadcasts and scopes events', async (t) => {
  const server = http.createServer((_req, res) => res.end('ok'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const hub = realtime.attachRealtime(server);
  assert.equal(realtime.attachRealtime(server), hub, 'attachRealtime is idempotent');
  const clients = [];

  t.after(async () => {
    for (const c of clients) { try { c.close(); } catch { /* gone */ } }
    realtime.closeRealtime();
    await new Promise((resolve) => server.close(resolve));
  });

  await assert.rejects(async () => {
    const bad = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { Cookie: 'connect.sid=s%3Anot-signed', Origin: 'http://localhost:5173' },
    });
    clients.push(bad);
    await opened(bad);
  }, /Unexpected server response|socket hang up|401/i);

  const a = new WebSocket(`ws://127.0.0.1:${port}/ws`, opts);
  const b = new WebSocket(`ws://127.0.0.1:${port}/ws`, opts);
  clients.push(a, b);
  await Promise.all([opened(a), opened(b)]);
  await new Promise((resolve) => setTimeout(resolve, 50)); // let the hub register both clients
  assert.equal(realtime.getSessionConnectionState('session-91'), 'connected');
  assert.equal(realtime.getSessionConnectionState('session-99'), 'disconnected');

  const gotA = nextMessage(a);
  const gotB = nextMessage(b);
  const sent = realtime.publish('employee.updated', { id: 42, salary: 1, ssn: 'secret' });
  assert.equal(sent, 2);
  const [eventA, eventB] = await Promise.all([gotA, gotB]);
  for (const event of [eventA, eventB]) {
    assert.equal(event.type, 'employee.updated');
    assert.deepEqual(event.payload, { id: 42 });
    assert.ok(Date.parse(event.timestamp));
    assert.match(event.eventId, /^[\w-]{20,}$/);
  }
  assert.equal(eventA.eventId, eventB.eventId, 'one publish has one eventId for all recipients');

  a.send(JSON.stringify({ type: 'subscribe', channels: ['notifications'] }));
  await nextMessage(a); // subscription ack
  let extra = false;
  a.once('message', () => { extra = true; });
  assert.equal(realtime.publish('employee.updated', { id: 43 }), 1, 'unsubscribed client skipped');
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(extra, false);

  const note = nextMessage(a);
  realtime.publish('notification.created', { id: 7 });
  assert.equal((await note).type, 'notification.created');

  a.close();
  b.close();
  await Promise.all([
    new Promise((resolve) => a.once('close', resolve)),
    new Promise((resolve) => b.once('close', resolve)),
  ]);
  await new Promise((resolve) => setTimeout(resolve, 50)); // let the hub drop the server-side clients
  assert.equal(realtime.getSessionConnectionState('session-91'), 'disconnected', 'a closed app leaves no live connection');
});

test('admin permission and role changes publish the targeted account event', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'adminRoutes.js'), 'utf8');
  assert.equal((src.match(/publish\('account\.permissions_changed', \{ userId \}\)/g) || []).length, 3);
});

test('origin policy accepts Tailscale origins for CORS and the WebSocket handshake', () => {
  const { isAllowedOrigin } = require('../utils/origins');
  for (const origin of [
    'http://192.168.1.10:5000',
    'http://100.64.0.1:5000',
    'http://100.101.102.103:5000',
    'http://100.127.255.254',
    'http://hris-server.tailabc.ts.net:5000',
    'https://hris-server.tailabc.ts.net',
  ]) assert.equal(isAllowedOrigin(origin), true, origin);
  for (const origin of [
    'http://100.63.255.255:5000',
    'http://100.128.0.1:5000',
    'http://8.8.8.8:5000',
    'http://ts.net.evil.com',
    'http://evil.ts.net.attacker.com',
    '',
  ]) assert.equal(isAllowedOrigin(origin), false, origin);
});

test('a client loaded from a Tailscale address can open the WebSocket', async (t) => {
  const server = http.createServer((_req, res) => res.end('ok'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  realtime.attachRealtime(server);
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: { Cookie: signedCookie, Origin: 'http://100.101.102.103:5000' },
  });

  t.after(async () => {
    try { ws.close(); } catch { /* gone */ }
    realtime.closeRealtime();
    await new Promise((resolve) => server.close(resolve));
  });

  await opened(ws);
  assert.equal(ws.readyState, WebSocket.OPEN);
});

test('account permission changes reach only the target user', async (t) => {
  const server = http.createServer((_req, res) => res.end('ok'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  realtime.attachRealtime(server);
  const target = new WebSocket(`ws://127.0.0.1:${port}/ws`, opts);
  const other = new WebSocket(`ws://127.0.0.1:${port}/ws`, opts92);

  t.after(async () => {
    for (const c of [target, other]) { try { c.close(); } catch { /* gone */ } }
    realtime.closeRealtime();
    await new Promise((resolve) => server.close(resolve));
  });

  await Promise.all([opened(target), opened(other)]);

  let leaked = false;
  other.once('message', () => { leaked = true; });
  const got = nextMessage(target);
  assert.equal(realtime.publish('account.permissions_changed', { userId: 91 }), 1);
  assert.equal((await got).type, 'account.permissions_changed');
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(leaked, false, 'another account must not receive the event');
  assert.equal(realtime.publish('account.permissions_changed', {}), 0, 'missing target fails closed');
});
