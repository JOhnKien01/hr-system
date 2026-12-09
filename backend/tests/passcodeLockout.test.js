// Security Passcode lockout policy: pure-helper tests (no database, no server).
//
// Five consecutive wrong attempts start a progressively longer lockout:
// 30s → 1m → 5m → 15m → 30m (max). Expiry clears the attempt count but KEEPS
// the escalation level; only a successful verification resets everything.
//
// Run with:  node tests/passcodeLockout.test.js
const assert = require('node:assert');
const {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_DURATIONS_SECONDS,
  MAX_LOCK_LEVEL,
  durationForLevel,
  formatRetryAfter,
  passcodeRateLimitMessage,
  getLockoutInfo,
  countFailedAttempt,
} = require('../utils/passcodeLockout');

// Policy constants cannot drift silently.
assert.strictEqual(MAX_FAILED_ATTEMPTS, 5);
assert.deepStrictEqual(LOCKOUT_DURATIONS_SECONDS, [30, 60, 300, 900, 1800]);
assert.strictEqual(MAX_LOCK_LEVEL, 5);
assert.strictEqual(durationForLevel(1), 30);
assert.strictEqual(durationForLevel(2), 60);
assert.strictEqual(durationForLevel(5), 1800);
assert.strictEqual(durationForLevel(6), 1800, 'escalation stops at the 30-minute cap');
assert.strictEqual(durationForLevel(0), 30);

// getLockoutInfo — no lockout recorded.
{
  const info = getLockoutInfo({ security_passcode_locked_until: null });
  assert.strictEqual(info.locked, false);
  assert.strictEqual(info.lockedUntil, null);
  assert.strictEqual(info.remainingSeconds, 0);
  assert.strictEqual(info.remainingAttempts, MAX_FAILED_ATTEMPTS);
}
{
  const info = getLockoutInfo(null);
  assert.strictEqual(info.locked, false);
}

// getLockoutInfo — an active lockout reports the remaining time, level,
// duration and zero remaining attempts.
{
  const now = new Date('2026-11-09T10:00:00+08:00');
  const until = new Date(now.getTime() + 25 * 1000);
  const info = getLockoutInfo({
    security_passcode_locked_until: until,
    security_passcode_failed_attempts: 5,
    security_passcode_lock_level: 1,
    security_passcode_last_lock_duration_seconds: 30,
  }, now);
  assert.strictEqual(info.locked, true);
  assert.strictEqual(info.lockedUntil.getTime(), until.getTime());
  assert.strictEqual(info.remainingSeconds, 25);
  assert.strictEqual(info.level, 1);
  assert.strictEqual(info.durationSeconds, 30);
  assert.strictEqual(info.remainingAttempts, 0);
}

// getLockoutInfo — an expired lockout counts as unlocked, reports full
// attempts, but keeps the escalation history for the next lockout.
{
  const now = new Date('2026-11-09T10:00:00+08:00');
  const until = new Date(now.getTime() - 1000);
  const info = getLockoutInfo({
    security_passcode_locked_until: until,
    security_passcode_failed_attempts: 5,
    security_passcode_lock_level: 3,
    security_passcode_last_lock_duration_seconds: 300,
  }, now);
  assert.strictEqual(info.locked, false);
  assert.strictEqual(info.remainingSeconds, 0);
  assert.strictEqual(info.failedAttempts, 5, 'the stale count is reported until the next request clears it');
  assert.strictEqual(info.remainingAttempts, 0);
  assert.strictEqual(info.level, 3);
  assert.strictEqual(info.durationSeconds, 300);
}

// getLockoutInfo — an unparseable stored value never locks anyone out.
{
  const info = getLockoutInfo({ security_passcode_locked_until: 'not-a-date' });
  assert.strictEqual(info.locked, false);
}

// countFailedAttempt — locks exactly at the fifth failure and escalates the
// level only when a lock actually starts.
{
  const { attempts, shouldLock, level, durationSeconds } = countFailedAttempt({ security_passcode_failed_attempts: 3 });
  assert.strictEqual(attempts, 4);
  assert.strictEqual(shouldLock, false);
  assert.strictEqual(level, 0);
  assert.strictEqual(durationSeconds, 0);
}
{
  const { attempts, shouldLock, level, durationSeconds } = countFailedAttempt({
    security_passcode_failed_attempts: 4,
    security_passcode_lock_level: 0,
  });
  assert.strictEqual(attempts, 5);
  assert.strictEqual(shouldLock, true);
  assert.strictEqual(level, 1);
  assert.strictEqual(durationSeconds, 30);
}
{
  const { level, durationSeconds } = countFailedAttempt({
    security_passcode_failed_attempts: 4,
    security_passcode_lock_level: 4,
  });
  assert.strictEqual(level, 5);
  assert.strictEqual(durationSeconds, 1800, 'the fifth lockout is capped at 30 minutes');
}
{
  const { attempts, shouldLock } = countFailedAttempt({});
  assert.strictEqual(attempts, 1);
  assert.strictEqual(shouldLock, false);
}

// Rate-limit responses name the actual reset time; they are not the lockout.
assert.strictEqual(formatRetryAfter(30), '30s');
assert.strictEqual(formatRetryAfter(125), '2m 5s');
assert.strictEqual(formatRetryAfter(900), '15m');
{
  const req = { rateLimit: { resetTime: new Date(Date.now() + 125_000) } };
  assert.match(
    passcodeRateLimitMessage(req).error,
    /Too many Security Passcode requests\. Please wait 2m [45]s before trying again\./,
  );
}

console.log('passcodeLockout.test.js: all assertions passed');
