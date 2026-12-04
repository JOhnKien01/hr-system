// Table III reference + leave-credit policy. Database-free.
// Run from backend/: node --test tests/tableIII.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  TABLE_III,
  TABLE_III_ENTRY_COUNT,
  daysPresentKey,
  tableIIICredit,
  isTableIIIDaysPresent,
} = require('../utils/tableIII');
const {
  daysPresentProblem,
  rangeProblem,
  vlCreditFor,
} = require('../utils/leaveCredit');

// The official reference, transcribed independently of the implementation so a
// typo in shared/tableIII.json fails here.
const OFFICIAL_TABLE_III = [
  [30.0, 1.25],
  [29.5, 1.229],
  [29.0, 1.208],
  [28.5, 1.188],
  [28.0, 1.167],
  [27.5, 1.146],
  [27.0, 1.125],
  [26.5, 1.104],
  [26.0, 1.083],
  [25.5, 1.063],
  [25.0, 1.042],
  [24.5, 1.021],
  [24.0, 1.0],
  [23.5, 0.979],
  [23.0, 0.958],
  [22.5, 0.938],
  [22.0, 0.917],
  [21.5, 0.896],
  [21.0, 0.875],
  [20.5, 0.854],
  [20.0, 0.833],
  [19.5, 0.813],
  [19.0, 0.792],
  [18.5, 0.771],
  [18.0, 0.75],
  [17.5, 0.729],
  [17.0, 0.708],
  [16.5, 0.687],
  [16.0, 0.667],
  [15.5, 0.646],
  [15.0, 0.625],
  [14.5, 0.604],
  [14.0, 0.583],
  [13.5, 0.562],
  [13.0, 0.542],
  [12.5, 0.521],
  [12.0, 0.5],
  [11.5, 0.479],
  [11.0, 0.458],
  [10.5, 0.437],
  [10.0, 0.417],
  [9.5, 0.396],
  [9.0, 0.375],
  [8.5, 0.354],
  [8.0, 0.333],
  [7.5, 0.312],
  [7.0, 0.292],
  [6.5, 0.271],
  [6.0, 0.25],
  [5.5, 0.229],
  [5.0, 0.208],
  [4.5, 0.187],
  [4.0, 0.167],
  [3.5, 0.146],
  [3.0, 0.125],
  [2.5, 0.104],
  [2.0, 0.083],
  [1.5, 0.062],
  [1.0, 0.042],
  [0.5, 0.021],
  [0.0, 0.0],
];

test('Table III holds all 61 entries and every value matches the official table', () => {
  assert.equal(OFFICIAL_TABLE_III.length, 61);
  assert.equal(TABLE_III_ENTRY_COUNT, 61);
  assert.equal(Object.keys(TABLE_III).length, 61);

  for (const [days, credit] of OFFICIAL_TABLE_III) {
    const key = days.toFixed(2);
    assert.ok(Object.prototype.hasOwnProperty.call(TABLE_III, key), `missing ${key}`);
    assert.equal(TABLE_III[key], credit, `days ${key}`);
    assert.equal(tableIIICredit(days), credit, `lookup ${key}`);
    assert.equal(tableIIICredit(key), credit, `lookup key ${key}`);
    assert.equal(isTableIIIDaysPresent(days), true);
  }
});

test('days present is a 0.00-30.00 half-day reference, never interpolated', () => {
  assert.equal(daysPresentKey(30), '30.00');
  assert.equal(daysPresentKey('24.5'), '24.50');
  assert.equal(daysPresentKey(0), '0.00');
  assert.equal(daysPresentKey(30.5), null);
  assert.equal(daysPresentKey(-0.5), null);
  assert.equal(daysPresentKey('abc'), null);
  // 24.25 days has no entry: it must be reported, not rounded to 24.00/24.50.
  assert.equal(daysPresentKey(24.25), null);
  assert.equal(tableIIICredit(24.25), null);
  assert.equal(isTableIIIDaysPresent(24.25), false);
  assert.match(daysPresentProblem(24.25), /0\.50-day increments/);
  assert.match(daysPresentProblem(31), /between 0\.00 and 30\.00/);
  assert.equal(daysPresentProblem(24.5), null);
});

test('the documented sample lookups return their exact credits', () => {
  const samples = {
    30: 1.25,
    29.5: 1.229,
    29: 1.208,
    28.5: 1.188,
    27: 1.125,
    24: 1.0,
    20: 0.833,
    15: 0.625,
    10: 0.417,
    5: 0.208,
    1: 0.042,
    0.5: 0.021,
    0: 0,
  };
  for (const [days, credit] of Object.entries(samples)) {
    assert.equal(tableIIICredit(Number(days)), credit, `days ${days}`);
  }
});

test('the covered period is inclusive, ordered and inside the ledger month', () => {
  assert.equal(rangeProblem('2026-09-01', '2026-09-30', '2026-09'), null);
  assert.equal(rangeProblem('2026-09-30', '2026-09-01', '2026-09'), 'The end date cannot be earlier than the start date.');
  assert.equal(rangeProblem('2026-09-01', '2026-10-01', '2026-09'), 'The covered period must start and end in the same month.');
  assert.equal(rangeProblem('2026-09-01', '2026-09-30', '2026-08'), 'The covered period must match the ledger month.');
  assert.equal(rangeProblem('2026-02-30', '2026-03-01', '2026-02'), 'Enter a valid start date.');
  assert.equal(rangeProblem(null, '2026-09-30', '2026-09'), 'Select a start date before the end date.');
  assert.equal(rangeProblem(null, null, '2026-09'), null);
});

test('Table III applies only while no Vacation Leave credit is left', () => {
  // No VL credits: the exact table value is the credit.
  assert.deepEqual(vlCreditFor({ daysPresent: 24, vlBalanceBefore: 0 }), {
    eligible: true,
    tableIIICredit: 1.0,
    expectedEarned: 1.0,
  });
  // A negative balance still means nothing is left.
  assert.equal(vlCreditFor({ daysPresent: 15, vlBalanceBefore: -2 }).eligible, true);
  // Credits remain: the existing monthly policy is preserved, not Table III.
  assert.deepEqual(vlCreditFor({ daysPresent: 24, vlBalanceBefore: 1.25 }), {
    eligible: false,
    tableIIICredit: 1.0,
    expectedEarned: 1.25,
  });
  // No days present: no automatic credit at all.
  assert.equal(vlCreditFor({ daysPresent: null, vlBalanceBefore: 0 }), null);
  assert.equal(vlCreditFor({ daysPresent: 24.25, vlBalanceBefore: 0 }), null);
});
