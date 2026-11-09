// Certificate DELETE body parsing.
//
// app.js mounts auditHistoryRoutes BEFORE the global express.json(), because the
// certificate POST carries up-to-60 MB base64 bodies and parses its own JSON.
// The DELETE routes depend on a JSON body too (current password / "DELETE"
// confirmation), but had no parser of their own — req.body was undefined, so
// both handlers answered 400 no matter what the client sent.
//
// This test recreates that mount order with the real router + real rate
// limiters and a stubbed controller/session, then sends actual DELETE requests
// and checks the controller receives the parsed body.
//
// Run with:  node tests/certificateDeleteBody.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const express = require('express');

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../controllers/auditHistoryController') {
    const echo = (req, res) => res.status(200).json({ received: req.body ?? null });
    return {
      getEmployeeCertificates: echo,
      createCertificate: echo,
      getCertificateFile: echo,
      deleteCertificate: echo,
      clearEmployeeCertificates: echo,
    };
  }
  if (request === '../middleware/auth') {
    return { requireSession: (req, res, next) => next() };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const auditHistoryRoutes = require('../routes/auditHistoryRoutes');
Module._load = originalLoad;

// Same order as app.js: router first, global parser after.
const app = express();
app.use('/api', auditHistoryRoutes);
app.use(express.json());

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

async function deleteJson(path, payload) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { status: response.status, data: await response.json() };
}

test('DELETE /certificates/:id receives the current password from the body', async () => {
  const { status, data } = await deleteJson('/api/certificates/9', { password: 'CurrentPass1!' });

  assert.equal(status, 200);
  assert.deepEqual(data.received, { password: 'CurrentPass1!' });
});

test('DELETE /employees/:id/certificates receives the DELETE confirmation', async () => {
  const { status, data } = await deleteJson('/api/employees/5/certificates', { confirmation: 'DELETE' });

  assert.equal(status, 200);
  assert.deepEqual(data.received, { confirmation: 'DELETE' });
});
