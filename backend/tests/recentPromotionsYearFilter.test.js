// Source-level guard for the year-scoped Recent Promotions view. The DB-backed
// suite covers the promotion derivation; these checks keep the year window
// digits-only and the picker sourced from real promotion dates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const controller = fs.readFileSync(
  path.resolve(__dirname, '../controllers/employeeController.js'), 'utf8'
);
const handler = controller.slice(
  controller.indexOf('exports.getRecentPromotions'),
  controller.indexOf('// =========================================================================\n// SUSPENSION RECORDS')
);

test('a validated year narrows the yearly window', () => {
  assert.match(handler, /\^\\d\{4\}\$\/\.test\(String\(req\.query\.year \|\| ''\)\)/);
  assert.match(handler, /windowYear === null\s*\?/);
  assert.match(handler, /pr\.date_from >= '\$\{windowYear\}-01-01'/);
  assert.match(handler, /pr\.date_from < '\$\{windowYear \+ 1\}-01-01'/);
  // Without an explicit year the window still follows the real current year.
  assert.match(handler, /DATE_FORMAT\(CURDATE\(\), '%Y-01-01'\)/);
});

test('the picker years come from the promotion rows, not a hardcoded range', () => {
  assert.match(handler, /YEAR\(pr\.date_from\) AS promotion_year/);
  assert.match(handler, /new Set\(promotions\.map\(\(row\) => Number\(row\.promotion_year\)\)/);
  assert.match(handler, /\.sort\(\(a, b\) => b - a\)/);
  assert.match(handler, /res\.json\(\{ period, year: requestedYear, years, promotions \}\)/);
});

test('newest promotions lead and equal dates sort by employee name', () => {
  assert.match(handler, /ORDER BY pr\.date_from DESC, name ASC/);
  assert.match(controller, /ORDER BY pr\.date_from DESC, name ASC\r?\n\s*LIMIT 5/);
});
