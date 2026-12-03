// Shared validation for the Security Passcode — the application unlock code,
// which is separate from the account password. The backend re-checks exactly
// the same rules (utils/passcodePolicy.js); this copy gives immediate feedback.
// Case-sensitivity matters: values are tested exactly as entered.
//
// Policy (2026-11): an alphanumeric passcode, not a PIN. 8–32 characters,
// letters and digits only, at least one of each, no repeated/single-character
// values, no runs like 12345678, no common words. Composition beyond that is
// deliberately not required: the code is typed many times a day and the
// per-account lockout, not forced symbols, is what makes guessing impractical.
const MIN_LENGTH = 8;
const MAX_LENGTH = 32;
const PIN_LENGTH = 6;

export const SECURITY_PASSCODE_MIN_LENGTH = MIN_LENGTH;
export const SECURITY_PASSCODE_MAX_LENGTH = MAX_LENGTH;
export const SECURITY_PASSCODE_PIN_LENGTH = PIN_LENGTH;
// Mirrors MAX_FAILED_ATTEMPTS in backend/utils/passcodeLockout.js. The server
// remains authoritative; this is only used for the initial UI copy.
export const SECURITY_PASSCODE_MAX_ATTEMPTS = 5;

const ALPHANUMERIC = /^[A-Za-z0-9]+$/;

// Runs shorter than this are ordinary text ("Hr12" is not a sequence).
const MIN_SEQUENCE_RUN = 4;
const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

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
    const reversed = [...row].reverse().join("");
    for (let index = 0; index + MIN_SEQUENCE_RUN <= row.length; index += 1) {
      const forward = row.slice(index, index + MIN_SEQUENCE_RUN);
      const backward = reversed.slice(index, index + MIN_SEQUENCE_RUN);
      if (lower.includes(forward) || lower.includes(backward)) return true;
    }
    return false;
  });
}

const COMMON_WORDS = [
  "password",
  "passcode",
  "admin",
  "welcome",
  "letmein",
  "iloveyou",
  "secret",
  "changeme",
  "temp123",
];

// Short human-readable reason the value is too guessable, or "" when it is not.
export function weakPasscodeReason(value) {
  const passcode = String(value ?? "");
  if (!passcode) return "";

  // An all-one-character value cannot contain both a letter and a number, so
  // the composition rule already rejects it; only runs and common words are
  // reachable here.
  const lower = passcode.toLowerCase();
  if (hasSequentialRun(lower)) return "a keyboard or alphabet sequence";
  if (COMMON_WORDS.some((word) => lower.includes(word))) return "a common word";
  return "";
}

export function securityPasscodeChecks(value, type = "alphanumeric") {
  const passcode = String(value ?? "");

  if (type === "pin") {
    return [
      {
        label: "6 Digits",
        met: /^[0-9]{6}$/.test(passcode),
      },
      {
        label: "0-9 only",
        met: passcode.length > 0 && /^[0-9]+$/.test(passcode),
      },
    ];
  }

  const weak = weakPasscodeReason(passcode);

  return [
    {
      label: "8+ Chars",
      met: passcode.length >= MIN_LENGTH,
    },
    {
      label: "≤32 Chars",
      met: passcode.length >= 1 && passcode.length <= MAX_LENGTH,
    },
    {
      label: "A-Z 0-9",
      met: passcode.length > 0 && ALPHANUMERIC.test(passcode),
    },
    {
      label: "Letter+Number",
      met: /[A-Za-z]/.test(passcode) && /[0-9]/.test(passcode),
    },
    {
      label: "No sequence",
      met: passcode.length > 0 && !weak,
    },
  ];
}

export function securityPasscodeScore(value, type = "alphanumeric") {
  return securityPasscodeChecks(value, type).filter((c) => c.met).length;
}

export function securityPasscodeStrength(value, type = "alphanumeric") {
  const checks = securityPasscodeChecks(value, type);
  const score = checks.filter((c) => c.met).length;
  if (score === 0) return "";
  const ratio = score / checks.length;
  if (ratio <= 0.4) return "Weak";
  if (ratio < 1) return "Medium";
  return "Strong";
}

export function securityPasscodeStrengthPercent(value, type = "alphanumeric") {
  const checks = securityPasscodeChecks(value, type);
  if (checks.length === 0) return 0;
  return (checks.filter((c) => c.met).length / checks.length) * 100;
}

export function validateSecurityPasscode(value, type = "alphanumeric") {
  const passcode = String(value ?? "");

  if (type === "pin") {
    if (!passcode) return "Enter a Security Passcode.";
    if (!/^[0-9]{6}$/.test(passcode)) {
      return "Security Passcode must be exactly 6 digits.";
    }
    return "";
  }

  if (!passcode) return "Enter a Security Passcode.";
  if (passcode.length < MIN_LENGTH) {
    return `Security Passcode must be at least ${MIN_LENGTH} characters.`;
  }
  if (passcode.length > MAX_LENGTH) {
    return `Security Passcode must be no more than ${MAX_LENGTH} characters.`;
  }
  if (!ALPHANUMERIC.test(passcode)) {
    return "Security Passcode can contain letters and numbers only.";
  }
  if (!/[A-Za-z]/.test(passcode) || !/[0-9]/.test(passcode)) {
    return "Security Passcode must include at least one letter and one number.";
  }
  const weak = weakPasscodeReason(passcode);
  if (weak) {
    return `Security Passcode must not be ${weak}.`;
  }
  return "";
}

export function validateSecurityPasscodeConfirmation(value, confirmation, type = "alphanumeric") {
  const passcodeError = validateSecurityPasscode(value, type);
  if (passcodeError) return passcodeError;
  if (String(value) !== String(confirmation)) {
    return "Confirmation does not match the Security Passcode.";
  }
  return "";
}

// "14:59" — the remaining lockout time as minutes:seconds (always zero-padded
// seconds; minutes are total minutes, so 15:00 reads plainly).
export function formatLockoutCountdown(totalSeconds) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
