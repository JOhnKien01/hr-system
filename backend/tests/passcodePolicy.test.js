// Security Passcode policy: the alphanumeric rules (8–32 characters, letters
// and numbers only, at least one of each, no repeated/sequential/common
// values). Pure helper tests — no database, no server.
//
// Run with:  node tests/passcodePolicy.test.js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MIN_LENGTH,
  MAX_LENGTH,
  invalidPasscodeReason,
} = require('../utils/passcodePolicy');

test('the policy is 8–32 characters', () => {
  assert.equal(MIN_LENGTH, 8);
  assert.equal(MAX_LENGTH, 32);
});

test('letter+number passcodes of at least 8 characters are accepted', () => {
  assert.equal(invalidPasscodeReason('Hris20261'), null);
  assert.equal(invalidPasscodeReason('Tr4nsport9'), null);
  assert.equal(invalidPasscodeReason('Zx9Qw2Lm'), null);
});

test('the minimum and maximum lengths are enforced', () => {
  assert.equal(
    invalidPasscodeReason('abc1234'),
    'Security Passcode must be at least 8 characters.'
  );
  assert.equal(invalidPasscodeReason(''), 'Enter a Security Passcode.');
  assert.equal(
    invalidPasscodeReason('a1'.repeat(17)),
    'Security Passcode must be no more than 32 characters.'
  );
});

test('only letters and numbers are accepted', () => {
  assert.equal(
    invalidPasscodeReason('Hris2026!'),
    'Security Passcode can contain letters and numbers only.'
  );
  assert.equal(
    invalidPasscodeReason('Hris 2026'),
    'Security Passcode can contain letters and numbers only.'
  );
  assert.equal(
    invalidPasscodeReason('Hris-2026'),
    'Security Passcode can contain letters and numbers only.'
  );
});

test('both a letter and a number are required', () => {
  assert.equal(
    invalidPasscodeReason('abcdefgh'),
    'Security Passcode must include at least one letter and one number.'
  );
  assert.equal(
    invalidPasscodeReason('12345678'),
    'Security Passcode must include at least one letter and one number.'
  );
});

test('a value made of one repeated character is rejected by composition', () => {
  // No single character can be both a letter and a number, so these never
  // reach the trivial-value check.
  assert.equal(
    invalidPasscodeReason('aaaaaaaa'),
    'Security Passcode must include at least one letter and one number.'
  );
  assert.equal(
    invalidPasscodeReason('11111111'),
    'Security Passcode must include at least one letter and one number.'
  );
});

test('runs of 4+ letters, digits or keyboard keys are rejected', () => {
  assert.equal(
    invalidPasscodeReason('Hris1234'),
    'Security Passcode must not be a keyboard or alphabet sequence.'
  );
  assert.equal(
    invalidPasscodeReason('2026qwerty'),
    'Security Passcode must not be a keyboard or alphabet sequence.'
  );
  assert.equal(
    invalidPasscodeReason('abcd1234'),
    'Security Passcode must not be a keyboard or alphabet sequence.'
  );
});

test('common words are rejected wherever they appear', () => {
  assert.equal(
    invalidPasscodeReason('Password1'),
    'Security Passcode must not be a common word.'
  );
  assert.equal(
    invalidPasscodeReason('myPassword1'),
    'Security Passcode must not be a common word.'
  );
  assert.equal(
    invalidPasscodeReason('HrisAdmin1'),
    'Security Passcode must not be a common word.'
  );
});
