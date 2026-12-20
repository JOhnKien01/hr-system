// Guards the wiring, not the guard itself: backup actions that show dialogs
// must also re-verify the Security Passcode on the server before doing work.
// Upload to cloud is deliberately excluded (automatic uploads already send
// backups to Drive).
//
// Run with:  node tests/backupPasscodeGuard.test.js
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'backup-passcode-guard-test-secret';
const assert = require('node:assert');
const router = require('../routes/backupRoutes');

const guarded = [
  ['delete', '/:id'],
  ['post', '/bulk-delete'],
  ['post', '/:id/export'],
  ['post', '/import'],
  ['post', '/:id/restore'],
  ['post', '/cloud/bulk-delete'],
  ['post', '/cloud/bulk-retrieve'],
  ['delete', '/cloud/:fileId'],
  ['post', '/cloud/:fileId/retrieve'],
];
const unguarded = [
  ['get', '/'],
  ['post', '/'],
  ['get', '/schedule'],
  ['put', '/schedule'],
  ['get', '/cloud/status'],
  ['get', '/cloud'],
  ['post', '/cloud/upload'],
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

for (const [method, path] of unguarded) {
  assert.ok(
    !handlers(method, path).includes('requirePasscodeForDestructiveAction'),
    `${method.toUpperCase()} ${path} must not require a passcode`,
  );
}

console.log('Backup passcode guard: all checks passed.');
