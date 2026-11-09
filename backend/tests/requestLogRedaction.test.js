// Access-log secret redaction.
//
// Secrets travel in query strings (e.g. the emailed confirm-email-change
// token), and requestLogger used to write the raw URL into both the start line
// and the finished-request line. It now masks the values of sensitive
// parameters while keeping the parameter names visible.
//
// The real middleware runs in a real Express app; the logger module is stubbed
// so the emitted entries can be asserted without writing to stdout.
//
// Run with:  node tests/requestLogRedaction.test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const Module = require('node:module');
const express = require('express');

const entries = [];

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '../utils/logger') {
    const record = (level) => (event, data) => entries.push({ level, event, ...data });
    return {
      createLogger: () => ({
        debug: record('debug'),
        info: record('info'),
        warn: record('warn'),
        error: record('error'),
      }),
      runWithRequestId: (id, fn) => fn(),
      formatError: (err) => err,
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const requestLogger = require('../middleware/requestLogger');
Module._load = originalLoad;

const app = express();
app.use(requestLogger);
app.get('/api/account/confirm-email-change', (req, res) => res.json({ ok: true }));
app.get('/api/health', (req, res) => res.json({ ok: true }));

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

test.beforeEach(() => {
  entries.length = 0;
});

function waitForFinishLine(event) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const poll = () => {
      const match = entries.find((entry) => entry.event === event);
      if (match) return resolve(match);
      if (Date.now() - startedAt > 1000) return reject(new Error(`no ${event} log line`));
      return setTimeout(poll, 5);
    };
    poll();
  });
}

test('sensitive query values are masked in the start and finish lines', async () => {
  const rawToken = 'a1b2c3d4e5f6';
  const response = await fetch(
    `${baseUrl}/api/account/confirm-email-change` +
      `?token=${rawToken}&key=key-123&secret=sec-456&password=pw-789` +
      `&passcode=pc-000&code=otp-111&page=2`,
  );
  assert.equal(response.status, 200);
  await response.json();

  const start = await waitForFinishLine('request_start');
  const finish = await waitForFinishLine('request_end');

  for (const entry of [start, finish]) {
    // The URL is logged with parameter names, but never the values.
    for (const raw of [rawToken, 'key-123', 'sec-456', 'pw-789', 'pc-000', 'otp-111']) {
      assert.equal(String(entry.query ?? entry.path).includes(raw), false, `raw value ${raw} leaked`);
    }
    assert.match(String(entry.query ?? entry.path), /token=\[redacted\]/);
    assert.match(String(entry.query ?? entry.path), /code=\[redacted\]/);
    // Non-sensitive parameters stay readable for diagnostics.
    assert.match(String(entry.query ?? entry.path), /page=2/);
  }
});

test('URLs without sensitive parameters are unchanged', async () => {
  const response = await fetch(`${baseUrl}/api/health?version=2&mode=test`);
  assert.equal(response.status, 200);
  await response.json();

  const start = await waitForFinishLine('request_start');
  assert.match(start.query, /version=2/);
  assert.match(start.query, /mode=test/);
  assert.doesNotMatch(start.query, /redacted/);
});
