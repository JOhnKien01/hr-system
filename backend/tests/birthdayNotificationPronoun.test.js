const assert = require('node:assert/strict');
const test = require('node:test');
const { processBirthdayReminders } = require('../utils/birthdayNotificationJob');

test('birthday notifications use the pronoun matching each person’s sex', async () => {
  const people = [
    { personnel_id: 1, full_name: 'Alex Male', date_of_birth: '1990-11-05', sex: 'Male' },
    { personnel_id: 2, full_name: 'Alex Female', date_of_birth: '1990-11-05', sex: 'Female' },
    { personnel_id: 3, full_name: 'Alex Unspecified', date_of_birth: '1990-11-05', sex: 'Unspecified' },
  ];
  const descriptions = [];
  const db = {
    async query(sql, values) {
      if (sql.includes('FROM personnel p')) return [people, []];
      if (sql.includes('INSERT INTO notifications')) {
        descriptions.push(values[3]);
        return [{ insertId: descriptions.length }, []];
      }
      return [{ insertId: 1 }, []];
    },
  };
  const logger = { error() {}, info() {}, debug() {} };

  await processBirthdayReminders({
    db,
    logger,
    now: new Date('2026-11-05T04:00:00.000Z'),
  });

  assert.deepEqual(descriptions, [
    'Alex Male is celebrating his birthday today.',
    'Alex Female is celebrating her birthday today.',
    'Alex Unspecified is celebrating their birthday today.',
  ]);
});
