// /api/auth/verify-email is rate-limited.
//
// It was the only credential endpoint with no limiter. The route now has a
// 30 / 15-minute per-address bucket (the per-code 5-attempt cap remains the
// primary defence). Invalid bodies still consume the bucket, which keeps this
// test independent of the database: the first 30 requests answer 400, the
// 31st is refused by the limiter with 429.
//
// Run with:  node tests/emailPinRateLimit.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const express = require('express');

const fakePool = {
  async execute() {
    throw new Error('the database must not be reached for an invalid body');
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../config/db') return { pool: fakePool };
  if (request === '../utils/mailer') {
    return { sendVerificationPin: async () => ({ sent: true }), sendResetEmail: async () => ({ sent: true }) };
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

test('the 31st verification request from one address is throttled', async () => {
  const body = JSON.stringify({ email: 'nobody@dotr.gov.ph', code: '12' });

  let lastStatus = null;
  for (let i = 0; i < 31; i += 1) {
    const response = await fetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    lastStatus = response.status;
    if (i < 30) assert.equal(response.status, 400, `request ${i + 1} should reach validation`);
    await response.arrayBuffer();
  }

  assert.equal(lastStatus, 429);
});
