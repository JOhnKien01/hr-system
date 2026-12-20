// Email-PIN verification: the 5-attempt cap per code is enforced atomically.
//
// The route used to read verification_attempts, compare, then increment — so
// parallel guesses all saw the same count and could exceed the cap. The wrong
// branch now increments conditionally (`... WHERE verification_attempts < 5`)
// and answers 429 when the UPDATE affected no row.
//
// The real auth router runs in a real Express app; the pool and mailer are
// stubbed (no database, no email).
//
// Run with:  node tests/emailPinAttemptCap.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const crypto = require('node:crypto');
const express = require('express');

const EMAIL = 'pending.user@dotr.gov.ph';
const CODE = '123456';

let row;
let barrier = null;

function freshRow(attempts = 0, verified = 0) {
  return {
    id: 11,
    status: verified ? 'active' : 'pending_verification',
    email_verified: verified,
    verification_code_hash: crypto.createHash('sha256').update(CODE).digest('hex'),
    verification_code_expires_at: new Date(Date.now() + 10 * 60 * 1000),
    verification_attempts: attempts,
  };
}

function enableReadBarrier() {
  let release;
  barrier = { readCount: 0, promise: new Promise((resolve) => { release = resolve; }), release };
}

const fakePool = {
  async execute(sql, params = []) {
    if (sql.includes('FROM users WHERE email = ?')) {
      const snapshot = { ...row };
      if (barrier) {
        barrier.readCount += 1;
        if (barrier.readCount >= 2) barrier.release();
        await barrier.promise; // both guesses hold the same pre-increment count
      }
      return [[snapshot]];
    }

    if (sql.includes('verification_code_expires_at > NOW()')) return [[{ ok: 1 }]];

    if (sql.includes('verification_attempts = verification_attempts + 1')) {
      if (row.verification_attempts >= 5) return [{ affectedRows: 0 }];
      row.verification_attempts += 1;
      return [{ affectedRows: 1 }];
    }

    if (sql.includes('email_verified = 1')) {
      if (row.email_verified !== 0) return [{ affectedRows: 0 }];
      row.email_verified = 1;
      row.status = 'pending_approval';
      row.verification_code_hash = null;
      row.verification_attempts = 0;
      return [{ affectedRows: 1 }];
    }

    return [{ affectedRows: 1 }];
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../utils/mailer') {
    return {
      sendVerificationPin: async () => ({ sent: true }),
      sendResetEmail: async () => ({ sent: true }),
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const authRoutes = require('../middleware/auth');
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function reset(attempts, verified) {
  row = freshRow(attempts, verified);
  barrier = null;
}

async function verify(code) {
  const response = await fetch(`${baseUrl}/api/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, code }),
  });
  return { status: response.status, data: await response.json() };
}

test('a wrong code increments the counter and answers 400', async () => {
  reset(0);

  const { status } = await verify('000000');

  assert.equal(status, 400);
  assert.equal(row.verification_attempts, 1);
});

test('five wrong codes are allowed, the sixth answers 429', async () => {
  reset(0);

  for (let i = 0; i < 5; i += 1) {
    assert.equal((await verify('000000')).status, 400);
  }
  assert.equal(row.verification_attempts, 5);

  const { status } = await verify('000000');
  assert.equal(status, 429);
  assert.equal(row.verification_attempts, 5, 'the cap must not be exceeded');
});

test('two concurrent guesses at 4 attempts cannot both consume the last slot', async () => {
  reset(4);
  enableReadBarrier();

  const [first, second] = await Promise.all([verify('000000'), verify('111111')]);

  barrier = null;
  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [400, 429]);
  assert.equal(row.verification_attempts, 5);
});

test('a correct code still activates the account', async () => {
  reset(3);

  const { status, data } = await verify(CODE);

  assert.equal(status, 200);
  assert.match(data.message, /verified/i);
  assert.equal(row.email_verified, 1);
  assert.equal(row.status, 'pending_approval');
  assert.equal(row.verification_attempts, 0);
});
