// utils/passcodePolicy.js
//
// The Security Passcode policy — the one definition the API checks, mirrored
// by frontend/src/utils/securityPasscode.js for immediate feedback. Change
// both together.
//
// A Security Passcode is an alphanumeric unlock code, not a PIN: 8–32
// characters, letters and digits only, at least one of each, and no
// repeated-character, sequential or common-word values. It is deliberately
// lighter than the account password policy (no forced uppercase/symbol):
// it is typed many times a day, and the per-account lockout in
// utils/passcodeLockout.js is what makes guessing impractical.
//
// Pure functions only — covered by tests/passcodePolicy.test.js.

const MIN_LENGTH = 8;
const MAX_LENGTH = 32;

const ALPHANUMERIC = /^[A-Za-z0-9]+$/;

// Runs shorter than this are ordinary text ("Hr12" is not a sequence).
const MIN_SEQUENCE_RUN = 4;
const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

function hasSequentialRun(lower) {
  let ascending = 1;
  let descending = 1;
  for (let index = 1; index < lower.length; index += 1) {
    const step = lower.charCodeAt(index) - lower.charCodeAt(index - 1);
    ascending = step === 1 ? ascending + 1 : 1;
    descending = step === -1 ? descending + 1 : 1;
    if (ascending >= MIN_SEQUENCE_RUN || descending >= MIN_SEQUENCE_RUN) return true;
  }

  return KEYBOARD_ROWS.some((row) => {
    const reversed = [...row].reverse().join('');
    for (let index = 0; index + MIN_SEQUENCE_RUN <= row.length; index += 1) {
      const forward = row.slice(index, index + MIN_SEQUENCE_RUN);
      const backward = reversed.slice(index, index + MIN_SEQUENCE_RUN);
      if (lower.includes(forward) || lower.includes(backward)) return true;
    }
    return false;
  });
}

const COMMON_WORDS = [
  'password',
  'passcode',
  'admin',
  'welcome',
  'letmein',
  'iloveyou',
  'secret',
  'changeme',
  'temp123',
];

// Short human-readable reason the value is too guessable, or '' when it is not.
function weakPasscodeReason(value) {
  const passcode = String(value ?? '');
  if (!passcode) return '';

  // An all-one-character value cannot contain both a letter and a number, so
  // the composition rule already rejects it; only runs and common words are
  // reachable here.
  const lower = passcode.toLowerCase();
  if (hasSequentialRun(lower)) return 'a keyboard or alphabet sequence';
  if (COMMON_WORDS.some((word) => lower.includes(word))) return 'a common word';
  return '';
}

const PIN_LENGTH = 6;
const PIN_TYPE = 'pin';
const ALPHA_TYPE = 'alphanumeric';

// null when the passcode is acceptable, otherwise the message to return to the
// client (same wording as the frontend validator). `type` selects the policy:
// 'pin' = exactly 6 digits; 'alphanumeric' = the classic 8-32 char rules.
function invalidPasscodeReason(value, type = ALPHA_TYPE) {
  const passcode = String(value ?? '');

  if (type === PIN_TYPE) {
    if (!passcode) return 'Enter a Security Passcode.';
    if (!/^[0-9]{6}$/.test(passcode)) {
      return 'Security Passcode must be exactly 6 digits.';
    }
    return null;
  }

  if (!passcode) return 'Enter a Security Passcode.';
  if (passcode.length < MIN_LENGTH) {
    return `Security Passcode must be at least ${MIN_LENGTH} characters.`;
  }
  if (passcode.length > MAX_LENGTH) {
    return `Security Passcode must be no more than ${MAX_LENGTH} characters.`;
  }
  if (!ALPHANUMERIC.test(passcode)) {
    return 'Security Passcode can contain letters and numbers only.';
  }
  if (!/[A-Za-z]/.test(passcode) || !/[0-9]/.test(passcode)) {
    return 'Security Passcode must include at least one letter and one number.';
  }
  const weak = weakPasscodeReason(passcode);
  if (weak) {
    return `Security Passcode must not be ${weak}.`;
  }
  return null;
}

module.exports = {
  MIN_LENGTH,
  MAX_LENGTH,
  PIN_LENGTH,
  PIN_TYPE,
  ALPHA_TYPE,
  weakPasscodeReason,
  invalidPasscodeReason,
};
