// ONE WebSocket hub for the whole app. It shares the HTTP server, the session
// cookie and the REST authorization model; it never carries records, only
// "something with this id changed" hints so clients re-fetch authoritative
// data over the existing REST endpoints.
const crypto = require('node:crypto');
const cookieSignature = require('cookie-signature');
const { WebSocketServer, WebSocket } = require('ws');
const SessionStore = require('./sessionStore');
const { pool } = require('../config/db');
const { isAllowedOrigin } = require('./origins');
const { createLogger } = require('./logger');

const log = createLogger('realtime');

const WS_PATH = '/ws';
const HEARTBEAT_MS = 30_000;
const MAX_CONNECTIONS = Math.max(1, Number(process.env.WS_MAX_CONNECTIONS) || 500);
const MAX_PER_USER = Math.max(1, Number(process.env.WS_MAX_PER_USER) || 5);

const EVENT_CHANNELS = {
  'employee.created': 'employees',
  'employee.updated': 'employees',
  'employee.deleted': 'employees',
  'leave.created': 'leave',
  'leave.updated': 'leave',
  'leave.status_changed': 'leave',
  'client.created': 'clients',
  'client.updated': 'clients',
  'client.deleted': 'clients',
  'notification.created': 'notifications',
  'account.permissions_changed': 'account',
};
// Only the target user's open sockets need to reload their account profile.
const TARGETED_EVENTS = new Set(['account.permissions_changed']);
const ALL_CHANNELS = Object.freeze([...new Set(Object.values(EVENT_CHANNELS))]);
const SAFE_PAYLOAD_KEYS = ['id', 'userId', 'notificationId', 'recordId'];

let wss = null;
let heartbeat = null;

function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    if (part.slice(0, at).trim() === name) return decodeURIComponent(part.slice(at + 1).trim());
  }
  return null;
}

// express-session signs the cookie value with cookie-signature and prefixes
// it with "s:". The plain sid is the key in hris_sessions.
function sessionIdFromCookie(header, secret) {
  const raw = readCookie(header, 'connect.sid');
  if (!raw) return null;
  if (!raw.startsWith('s:')) return null; // unsigned session cookies are not issued here
  const sid = cookieSignature.unsign(raw.slice(2), secret);
  return typeof sid === 'string' && /^[\w-]{10,128}$/.test(sid) ? sid : null;
}

function buildEvent(type, payload = {}, { now, eventId } = {}) {
  const out = { type };
  for (const key of SAFE_PAYLOAD_KEYS) {
    const value = payload?.[key];
    if (value === undefined || value === null) continue;
    out.payload = out.payload || {};
    out.payload[key] = typeof value === 'number' && Number.isSafeInteger(value)
      ? value
      : String(value).slice(0, 100);
  }
  out.payload = out.payload || {};
  out.timestamp = (now || (() => new Date().toISOString()))();
  out.eventId = eventId || crypto.randomUUID();
  return out;
}

function sanitizeChannels(input) {
  const wanted = Array.isArray(input) ? input : [];
  const picked = wanted.filter((c) => ALL_CHANNELS.includes(c));
  return picked.length ? [...new Set(picked)] : [...ALL_CHANNELS];
}

// REST reads are guarded only by requireSession (there is no role system in
// this app), so a signed-in session may receive every event its REST reads
// already expose. Keep this as a gate so tightening REST access later has an
// obvious counterpart here.
function canReceiveEvent(identity, event) {
  return Boolean(
    identity && Number.isSafeInteger(identity.userId) && identity.userId > 0
    && identity.status === 'active'
    && EVENT_CHANNELS[event?.type],
  );
}

async function authenticateUpgrade(req) {
  const sid = sessionIdFromCookie(req.headers.cookie, process.env.SESSION_SECRET);
  if (!sid) return null;
  const [[row]] = await pool.query(
    `SELECT data FROM ${SessionStore.STORE_TABLE} WHERE session_id = ? AND expires > NOW()`,
    [sid],
  );
  if (!row) return null;
  let data;
  try { data = JSON.parse(row.data); } catch { return null; }
  const userId = Number(data?.passport?.user);
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;

  // Same check as passport.deserializeUser: a deactivated account's sockets
  // must not keep receiving data after its REST requests start getting 401.
  const [[user]] = await pool.query(
    'SELECT id, status, role FROM users WHERE id = ?',
    [userId],
  );
  if (!user || user.status !== 'active') return null;
  return { userId, status: user.status, role: user.role, sessionId: sid };
}

function rejectUpgrade(socket, status, reason) {
  socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

async function stillAuthorized(identity) {
  try {
    const [[row]] = await pool.query(
      `SELECT 1 FROM ${SessionStore.STORE_TABLE} WHERE session_id = ? AND expires > NOW()`,
      [identity.sessionId],
    );
    if (!row) return false;
    const [[user]] = await pool.query('SELECT status FROM users WHERE id = ?', [identity.userId]);
    return user?.status === 'active';
  } catch {
    return false; // fail closed on DB errors
  }
}

function attachRealtime(httpServer) {
  if (wss) return wss;
  wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return rejectUpgrade(socket, 400, 'Bad Request'); }
    if (pathname !== WS_PATH) return; // other upgrade handlers, if any, keep working

    if (!isAllowedOrigin(req.headers.origin)) return rejectUpgrade(socket, 403, 'Forbidden');
    authenticateUpgrade(req)
      .then((identity) => {
        if (!identity) return rejectUpgrade(socket, 401, 'Unauthorized');
        if (wss.clients.size >= MAX_CONNECTIONS) return rejectUpgrade(socket, 503, 'Service Unavailable');

        const sameUser = [...wss.clients].filter((c) => c.identity?.userId === identity.userId);
        if (sameUser.length >= MAX_PER_USER) {
          sameUser.sort((a, b) => a.connectedAt - b.connectedAt)[0].close(4003, 'Too many connections');
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          ws.identity = identity;
          ws.subscriptions = new Set(ALL_CHANNELS);
          ws.connectedAt = Date.now();
          ws.isAlive = true;
          ws.on('pong', () => { ws.isAlive = true; });
          ws.on('message', (raw) => {
            let msg;
            try { msg = JSON.parse(raw.toString()); } catch { return; }
            if (msg?.type !== 'subscribe') return;
            ws.subscriptions = new Set(sanitizeChannels(msg.channels)); // can only narrow
            ws.send(JSON.stringify({ type: 'subscribed', channels: [...ws.subscriptions] }));
          });
          wss.emit('connection', ws, req);
        });
      })
      .catch((err) => {
        log.error('upgrade_failed', { error: err?.message });
        rejectUpgrade(socket, 500, 'Internal Server Error');
      });
  });

  wss.on('connection', (ws) => {
    log.info('client_connected', { userId: ws.identity.userId, clients: wss.clients.size });
    ws.on('close', () => log.info('client_disconnected', { userId: ws.identity?.userId }));
    ws.on('error', (err) => log.warn('client_error', { error: err.message }));
  });

  heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      stillAuthorized(ws.identity).then((ok) => {
        if (ws.readyState === WebSocket.OPEN && !ok) ws.close(4001, 'Session expired');
        else if (ws.readyState === WebSocket.OPEN) ws.ping();
      });
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();
  return wss;
}

// A signed-in device keeps one WebSocket open. When the desktop app is closed
// (including a forced close during an update), that socket goes away while the
// session row and users.current_session_id survive. Login uses this to tell a
// live device apart from an abandoned session.
//
// 'unknown' means the hub was never attached (unit tests, or startup failure):
// callers keep the previous single-session behaviour instead of releasing a
// session they cannot inspect.
function getSessionConnectionState(sessionId) {
  if (!wss) return 'unknown';
  if (!sessionId) return 'disconnected';
  for (const ws of wss.clients) {
    if (ws.readyState === WebSocket.OPEN && ws.identity?.sessionId === sessionId) return 'connected';
  }
  return 'disconnected';
}

function closeRealtime() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  if (wss) { for (const ws of wss.clients) ws.terminate(); wss.close(); }
  wss = null;
}

// Called by controllers AFTER the DB has confirmed the write. Never throws:
// a broadcast problem must not turn a successful database mutation into a 500.
function publish(type, payload) {
  if (!wss || !EVENT_CHANNELS[type]) return 0;
  const event = buildEvent(type, payload);
  const targetUserId = TARGETED_EVENTS.has(type) ? Number(payload?.userId) : null;
  if (TARGETED_EVENTS.has(type) && (!Number.isSafeInteger(targetUserId) || targetUserId <= 0)) return 0;
  let sent = 0;
  for (const ws of wss.clients) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (targetUserId && ws.identity.userId !== targetUserId) continue;
    if (!canReceiveEvent(ws.identity, event)) continue;
    if (!ws.subscriptions.has(EVENT_CHANNELS[type])) continue;
    try {
      ws.send(JSON.stringify(event));
      sent += 1;
    } catch (err) {
      log.warn('publish_failed', { error: err.message, type });
    }
  }
  return sent;
}

module.exports = {
  attachRealtime, closeRealtime, publish, getSessionConnectionState,
  // exported for unit tests
  WS_PATH, EVENT_CHANNELS, ALL_CHANNELS, readCookie, sessionIdFromCookie,
  buildEvent, sanitizeChannels, canReceiveEvent,
};
