// Days-present derivation for a covered period. Database-free.
// Run from backend/: node --test tests/leaveAttendance.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  calendarDaysBetween,
  attendanceForPeriod,
} = require('../utils/leaveAttendance');

const absence = (paid, withoutPay = null) => ({
  absence_with_pay: paid,
  absence_without_pay: withoutPay,
});

test('the covered period counts inclusive calendar days', () => {
  assert.equal(calendarDaysBetween('2026-09-01', '2026-09-30'), 30);
  assert.equal(calendarDaysBetween('2026-09-01', '2026-09-01'), 1);
  assert.equal(calendarDaysBetween('2026-10-01', '2026-10-31'), 31);
  assert.equal(calendarDaysBetween('2026-09-30', '2026-09-01'), null);
});

test('the covered period counts calendar days (weekends included)', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(2), absence(0.5)],
  });
  assert.equal(result.calendarDays, 30);
  assert.equal(result.daysPresent, 30);
  assert.equal(result.tableIIICredit, 1.25);
  assert.equal(result.verified, true);
});

test('a covered period with no deduction reports the calendar span', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(1, 'LWOP')],
  });
  assert.equal(result.daysPresent, 30);
  assert.equal(result.verified, true);
});

test('numeric LWOP text does not change the calendar span', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(0, '2')],
  });
  assert.equal(result.daysPresent, 30);
  assert.equal(result.verified, true);
});

test('a 31-day month is capped at the 30.00 Table III maximum', () => {
  const result = attendanceForPeriod({
    startDate: '2026-10-01',
    endDate: '2026-10-31',
    rows: [],
  });
  assert.equal(result.calendarDays, 31);
  assert.equal(result.daysPresent, 30);
  assert.equal(result.tableIIICredit, 1.25);
  assert.equal(result.verified, true);
  assert.match(result.notes.join(' '), /maximum/i);
});

test('a 30-day month is a valid Table III entry', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(0.25)],
  });
  assert.equal(result.daysPresent, 30);
  assert.equal(result.tableIIICredit, 1.25);
  assert.equal(result.verified, true);
});

test('a 30-day month stays at the 30.00 Table III maximum', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(40)],
  });
  assert.equal(result.daysPresent, 30);
  assert.equal(result.tableIIICredit, 1.25);
});

test('an empty period is a full 30.00-day baseline and says so', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [],
  });
  assert.equal(result.daysPresent, 30);
  assert.equal(result.entryCount, 0);
  assert.equal(result.verified, true);
  assert.match(result.notes.join(' '), /No leave or absence is recorded/);
});

test('a leave record outside the covered period is not deducted', () => {
  const result = attendanceForPeriod({
    startDate: '2026-12-16',
    endDate: '2026-12-31',
    rows: [
      { absence_with_pay: 5, absence_without_pay: null, period_start: '2026-12-01', period_end: '2026-12-05' },
      { absence_with_pay: 2, absence_without_pay: null },
    ],
  });
  // The first record falls outside the range and is ignored; the second has
  // no date information, so it keeps the legacy month-level behaviour, but the
  // days present are still the calendar days.
  assert.equal(result.daysPresent, 16);
  assert.equal(result.entryCount, 1);
});

test('an invalid period reports no figure instead of assuming days', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-30',
    endDate: '2026-09-01',
    rows: [],
  });
  assert.equal(result.daysPresent, null);
  assert.equal(result.verified, false);
});
