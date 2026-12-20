// Structural guard for the Dashboard permission split.
//
// The Dashboard has its own `dashboard.view` permission. It must not depend on
// the Plantilla Employees `employees.view` permission, and the shared read
// endpoints it calls must accept `dashboard.view` as well as the page module's
// own view permission.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const { MODULES, defaultPermissions, hasPermission, mergePermissions } = require('../utils/permissions');

const routes = fs.readFileSync(path.join(__dirname, '..', 'routes', 'employeeRoutes.js'), 'utf8');
const middleware = fs.readFileSync(path.join(__dirname, '..', 'middleware', 'permissions.js'), 'utf8');

test('dashboard module declares the view action and both roles default to it', () => {
  assert.deepEqual(MODULES.dashboard.actions, ['view']);
  assert.equal(MODULES.dashboard.pages[0].label, 'Dashboard');
  assert.equal(defaultPermissions('user').dashboard.view, true);
  assert.equal(defaultPermissions('admin').dashboard.view, true);
});

test('revoking Plantilla Employees view does not revoke Dashboard view', () => {
  const effective = mergePermissions('user', [
    { module: 'employees', action: 'view', allowed: 0 },
  ]);
  assert.equal(hasPermission(effective, 'employees', 'view'), false);
  assert.equal(hasPermission(effective, 'dashboard', 'view'), true);
});

test('dashboard endpoints require dashboard.view', () => {
  assert.match(
    routes,
    /router\.get\('\/employees\/dashboard-stats', requirePermission\('dashboard', 'view'\)/
  );
  assert.match(
    routes,
    /router\.get\('\/employees\/dashboard\/recent-promotions', requirePermission\('dashboard', 'view'\)/
  );
});

test('dashboard shared read endpoints accept dashboard.view', () => {
  for (const pattern of [
    /router\.get\(\s*'\/employees\/organizational-units',\s*requireAnyPermission\(\[[\s\S]*?module: 'dashboard', action: 'view'[\s\S]*?\]\),/,
    /router\.get\('\/employees\/contract', requireAnyPermission\(\[[\s\S]*?module: 'dashboard', action: 'view'[\s\S]*?\]\),/,
    /router\.get\('\/employees\/dropdowns', requireAnyPermission\(\[[\s\S]*?module: 'dashboard', action: 'view'[\s\S]*?\]\),/,
    /router\.get\('\/employees', requireAnyPermission\(\[[\s\S]*?module: 'dashboard', action: 'view'[\s\S]*?\]\),/,
  ]) {
    assert.match(routes, pattern);
  }
  assert.match(middleware, /function requireAnyPermission\(checks\)/);
  assert.match(middleware, /requireAnyPermission/);
});
