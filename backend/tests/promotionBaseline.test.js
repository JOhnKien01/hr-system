// Promotion baseline selection — the rule that decides whether an employee is
// eligible for a promotion and which service record the new entry builds on.
//
// Run with:  node tests/promotionBaseline.test.js
//
// Records are passed newest-first, matching the ORDER BY used by
// appendServiceRecord (date_from DESC, service_record_id DESC).
const assert = require('node:assert');
const { selectPromotionBaseline } = require('../controllers/employeeController');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok - ${name}`);
}

console.log('selectPromotionBaseline');

// --- zero records: the only ineligible case -------------------------------
test('returns null for zero records', () => {
  assert.strictEqual(selectPromotionBaseline([]), null);
});
test('returns null for a null/undefined list', () => {
  assert.strictEqual(selectPromotionBaseline(null), null);
  assert.strictEqual(selectPromotionBaseline(undefined), null);
});

// --- exactly one record: eligible whether open or closed -------------------
test('uses a single OPEN record as the baseline', () => {
  const only = { service_record_id: 1, date_to: null };
  assert.strictEqual(selectPromotionBaseline([only]), only);
});
test('uses a single CLOSED record as the baseline', () => {
  const only = { service_record_id: 2, date_to: '2017-10-14' };
  assert.strictEqual(selectPromotionBaseline([only]), only);
});

// --- many records: prefer the open one, else the newest --------------------
test('prefers the open record among several', () => {
  const open = { service_record_id: 2, date_to: null };
  const newestClosed = { service_record_id: 3, date_to: '2026-01-01' };
  assert.strictEqual(selectPromotionBaseline([newestClosed, open]), open);
});
test('falls back to the newest record when none is open', () => {
  const newest = { service_record_id: 9, date_to: '2024-06-01' };
  const older = { service_record_id: 8, date_to: '2017-10-14' };
  assert.strictEqual(selectPromotionBaseline([newest, older]), newest);
});

console.log(`\n${passed} promotion-baseline tests passed.`);
