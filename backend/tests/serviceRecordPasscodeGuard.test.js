// Guards the wiring, not the guard itself: a service-record write must never
// reach its controller without the server-side passcode check. The guard's
// behaviour is covered by purgePasscodeGuard.test.js; this pins the routes.
//
// Run with:  node tests/serviceRecordPasscodeGuard.test.js
require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });
const assert = require('node:assert');
const router = require('../routes/employeeRoutes');

const guarded = [
  ['put', '/employees/:id/service-record/:srId'],
  ['post', '/employees/:id/service-record/:srId/void'],
  ['delete', '/employees/:id/service-record/separation'],
  ['put', '/employees/contract/:id/service-records/:recordId'],
  ['delete', '/employees/contract/:id/service-records/:recordId'],
];
const unguardedReads = [
  ['get', '/employees/:id/service-record'],
  ['get', '/employees/:id/service-record/separation'],
  ['get', '/employees/contract/:id/service-records'],
];

const handlers = (method, path) => {
  const layer = router.stack.find(
    (entry) => entry.route && entry.route.path === path && entry.route.methods[method],
  );
  assert.ok(layer, `${method.toUpperCase()} ${path} is registered`);
  return layer.route.stack.map((handler) => handler.name);
};

for (const [method, path] of guarded) {
  assert.ok(
    handlers(method, path).includes('requirePasscodeForDestructiveAction'),
    `${method.toUpperCase()} ${path} must re-verify the Security Passcode`,
  );
}

for (const [method, path] of unguardedReads) {
  assert.ok(
    !handlers(method, path).includes('requirePasscodeForDestructiveAction'),
    `${method.toUpperCase()} ${path} is read-only and must not prompt for a passcode`,
  );
}

console.log('Service Record passcode guard: all checks passed.');
