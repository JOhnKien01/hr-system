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

test('recorded leave days are deducted from the calendar span', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(2), absence(0.5)],
  });
  assert.equal(result.calendarDays, 30);
  assert.equal(result.leaveDays, 2.5);
  assert.equal(result.daysPresent, 27.5);
  assert.equal(result.tableIIICredit, 1.146);
  assert.equal(result.verified, true);
});

test('text LWOP cannot be deducted and is reported as unverified', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(1, 'LWOP')],
  });
  // The calendar span minus the numeric part only - never a silent guess.
  assert.equal(result.daysPresent, 29);
  assert.equal(result.verified, false);
  assert.match(result.notes.join(' '), /leave without pay could not be deducted/i);
});

test('numeric LWOP text is a day count and is deducted', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(0, '2')],
  });
  assert.equal(result.daysPresent, 28);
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

test('a figure between Table III entries is not rounded', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(0.25)],
  });
  assert.equal(result.daysPresent, 29.75);
  assert.equal(result.tableIIICredit, null);
  assert.equal(result.verified, false);
  assert.match(result.notes.join(' '), /0\.50-day step/);
});

test('absences larger than the period never produce a negative days present', () => {
  const result = attendanceForPeriod({
    startDate: '2026-09-01',
    endDate: '2026-09-30',
    rows: [absence(40)],
  });
  assert.equal(result.daysPresent, 0);
  assert.equal(result.tableIIICredit, 0);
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
  // no date information, so it keeps the legacy month-level behaviour.
  assert.equal(result.leaveDays, 2);
  assert.equal(result.daysPresent, 14);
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
