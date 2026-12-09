// Audit attribution cannot be chosen by the client.
//
// Audit rows used to fall back to the caller-supplied X-Actor header, and
// POST /system-logs accepted any action, so any signed-in caller could
// attribute changes to a coworker or insert forged history entries.
//
// Two rules are covered here:
//   1. resolveAuditActor names the session account, never a header.
//   2. The login event is written by POST /auth/login itself — the only place
//      that knows a session was created. The client-reported POST /system-logs
//      endpoint no longer exists.
//
// Run with:  node tests/auditAttribution.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const express = require('express');
const session = require('express-session');
const passport = require('passport');
const bcrypt = require('bcryptjs');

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

// ── POST /auth/login writes the login event ────────────────────────────────

const PASSWORD = 'Str0ng!Pass';
const account = {
  id: 7,
  email: 'maria@dotr.gov.ph',
  name: 'Maria Santos',
  password_hash: bcrypt.hashSync(PASSWORD, 4),
  status: 'active',
  role: 'user',
  email_verified: 1,
};

let inserts = [];

const fakePool = {
  async execute(sql, params = []) {
    if (/FROM users WHERE email = \?/.test(sql)) {
      return [[account].filter((row) => row.email === params[0])];
    }
    return [[]];
  },
  async query(sql, params = []) {
    if (sql.startsWith('INSERT INTO system_log')) {
      inserts.push(params);
      return [{ insertId: inserts.length }];
    }
    return [[]];
  },
};

const noopLogger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
};

function withStubs(stubs, fn) {
  const originalLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (Object.prototype.hasOwnProperty.call(stubs, request)) return stubs[request];
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    return fn();
  } finally {
    Module._load = originalLoad;
  }
}

const baseStubs = {
  '../config/db': { pool: fakePool },
  '../utils/logger': { createLogger: () => noopLogger, formatError: (err) => err.message },
  '../utils/mailer': { sendVerificationPin: async () => ({ sent: true }), sendResetEmail: async () => ({ sent: true }) },
<<<<<<< HEAD
  '../utils/sessionStore': { destroyUserSessions: async () => {} },
=======
  '../utils/sessionStore': { destroyUserSessions: async () => {}, hasActiveSession: async () => false, setUserCurrentSession: async () => {}, clearUserCurrentSession: async () => {} },
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
};

const authRouter = withStubs(baseStubs, () => require('../middleware/auth'));

let server;
let baseUrl;

test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use(session({ secret: 'test-secret', resave: false, saveUninitialized: false }));
  app.use(passport.initialize());
  app.use('/api/auth', authRouter);

  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function login(password, headers = {}) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ email: account.email, password }),
  });
  return { status: response.status, data: await response.json() };
}

test('a successful login writes the event attributed to the session account', async () => {
  inserts = [];

  const { status } = await login(PASSWORD, { 'X-Actor': 'Attacker' });

  assert.equal(status, 200);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0][0], 'Maria Santos'); // performed_by
  assert.equal(inserts[0][1], 'user logged in'); // action
});

test('a failed login writes nothing', async () => {
  inserts = [];

  const { status } = await login('Wr0ng!Pass1');

  assert.equal(status, 401);
  assert.equal(inserts.length, 0);
});
