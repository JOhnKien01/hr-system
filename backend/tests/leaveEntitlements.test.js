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

test('the overview starts with the ledger categories and reuses its summary', () => {
  // VL and SL come first, from the ledger itself, and their remaining figures
  // are the ledger's own balances (no second balance calculation).
  assert.match(utils, /const LEDGER_CATEGORIES = \[/);
  assert.match(utils, /code: 'VL', label: 'Vacation Leave \(VL\)', leaveType: 'VL'/);
  assert.match(utils, /code: 'SL', label: 'Sick Leave \(SL\)', leaveType: 'SL'/);
  assert.match(utils, /SUM\(l\.earned\)/);
  assert.match(utils, /SUM\(l\.absence_with_pay\)/);
  assert.match(utils, /l\.voided_at IS NULL/);
  assert.match(utils, /function annualLeaveOverview\(db, personnelId, year, \{ vl = 0, sl = 0 \} = \{\}\)/);
  assert.match(controller, /annualLeaveOverview\(pool, req\.params\.id, year, view\.summary\)/);
});

test('the overview renders FL/ML 5, SPL 3 and Wellness 5 even when unconfigured', () => {
  // A stored 0 (the seed value) means "not configured yet", so the office's
  // standard allotment is shown instead of a blank row.
  assert.match(utils, /const DEFAULT_ANNUAL_DAYS = \{ FL_ML: 5, SPL: 3, WL: 5 \}/);
  assert.match(utils, /configured > 0 \? configured : DEFAULT_ANNUAL_DAYS\[row\.leave_code\] \?\? 0/);
  // The three rows are rendered in this fixed order, missing row or not.
  const tracked = utils.slice(
    utils.indexOf('const TRACKED_CATEGORIES'),
    utils.indexOf('async function loadEntitlements')
  );
  assert.match(tracked, /code: 'FL_ML', label: 'FL\/ML', daysColumn: 'vl_fl_days'/);
  assert.match(tracked, /code: 'SPL', label: 'SPL', daysColumn: 'spl_days'/);
  assert.match(tracked, /code: 'WL', label: 'Wellness Leave', daysColumn: 'wl_days'/);
  assert.match(utils, /total: row \? row\.total : DEFAULT_ANNUAL_DAYS\[item\.code\] \?\? 0/);
  assert.match(utils, /for \(const item of \[\.\.\.tracked, \.\.\.extra\]\)/);
});

test('FL/ML is tracked but never counted again in the total remaining', () => {
  assert.match(utils, /const FL_ML_CODE = 'FL_ML'/);
  assert.match(utils, /\.filter\(\(item\) => item\.code !== FL_ML_CODE\)/);
  // SPL and Wellness stay independent configured categories.
  assert.match(utils, /total: Number\(item\.total\.toFixed\(3\)\)/);
  assert.match(utils, /remaining: Number\(\(item\.total - used\)\.toFixed\(3\)\)/);
});
