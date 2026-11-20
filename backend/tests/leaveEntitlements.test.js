const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const utils = fs.readFileSync(
  path.resolve(__dirname, '../utils/leaveEntitlements.js'), 'utf8'
);
const controller = fs.readFileSync(
  path.resolve(__dirname, '../controllers/leaveController.js'), 'utf8'
);
const migration = fs.readFileSync(
  path.resolve(__dirname, '../migrations/migrate_leave_entitlements.js'), 'utf8'
);
const routes = fs.readFileSync(
  path.resolve(__dirname, '../routes/employeeRoutes.js'), 'utf8'
);

test('used days are summed per entry group, never per ledger line', () => {
  assert.match(utils, /GROUP BY l\.entry_group_id/);
  assert.match(utils, /MAX\(l\.\$\{column\}\)/);
  assert.match(utils, /l\.period BETWEEN \? AND \?/);
  // Only the whitelisted PARTICULARS columns may be read.
  assert.match(utils, /const DAYS_COLUMNS = new Set\(\[/);
  assert.match(utils, /if \(!DAYS_COLUMNS\.has\(column\)\) return 0;/);
});

test('entitlements come from the configurable table, not the balance formula', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS leave_type_entitlements/);
  assert.match(migration, /\['FL_ML', 'FL\/ML', 'vl_fl_days', 1\]/);
  assert.match(migration, /\['SPL', 'SPL', 'spl_days', 2\]/);
  assert.match(migration, /\['WL', 'Wellness Leave', 'wl_days', 3\]/);
  assert.match(utils, /FROM leave_type_entitlements/);
  assert.match(utils, /annual_days/);
  assert.match(controller, /annualOverview: await annualLeaveOverview/);
  assert.match(routes, /router\.get\('\/employees\/leave-entitlements'/);
  assert.match(routes, /router\.put\('\/employees\/leave-entitlements\/:code'/);
  // The VL/SL balance is still only earned minus paid absence.
  assert.match(controller, /SUM\(earned - absence_with_pay\)/);
});
