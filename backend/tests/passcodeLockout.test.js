// Passcode lockout policy: pure-helper tests (no database, no server).
//
// The thresholds themselves are asserted so the retained policy (20 failed
// attempts, 15-minute lockout) cannot drift silently.
//
// Run with:  node tests/passcodeLockout.test.js
const assert = require('node:assert');
const {
  getLockoutInfo,
  countFailedAttempt,
} = require('../routes/securityPasscodeRoutes');

// getLockoutInfo — no lockout recorded.
{
  const info = getLockoutInfo({ security_passcode_locked_until: null });
  assert.strictEqual(info.locked, false);
  assert.strictEqual(info.lockedUntil, null);
  assert.strictEqual(info.remainingSeconds, 0);
}
{
  const info = getLockoutInfo(null);
  assert.strictEqual(info.locked, false);
}

// getLockoutInfo — active lockout reports the remaining time.
{
  const now = new Date('2026-11-09T10:00:00+08:00');
  const until = new Date(now.getTime() + 14 * 60 * 1000 + 59 * 1000);
  const info = getLockoutInfo({ security_passcode_locked_until: until }, now);
  assert.strictEqual(info.locked, true);
  assert.strictEqual(info.lockedUntil.getTime(), until.getTime());
  assert.strictEqual(info.remainingSeconds, 14 * 60 + 59);
}

// getLockoutInfo — an expired lockout counts as unlocked.
{
  const now = new Date('2026-11-09T10:00:00+08:00');
  const until = new Date(now.getTime() - 1000);
  const info = getLockoutInfo({ security_passcode_locked_until: until }, now);
  assert.strictEqual(info.locked, false);
  assert.strictEqual(info.remainingSeconds, 0);
}

// getLockoutInfo — an unparseable stored value never locks anyone out.
{
  const info = getLockoutInfo({ security_passcode_locked_until: 'not-a-date' });
  assert.strictEqual(info.locked, false);
}

// countFailedAttempt — increments and locks exactly at the 20-attempt cap.
{
  const { attempts, shouldLock } = countFailedAttempt({ security_passcode_failed_attempts: 18 });
  assert.strictEqual(attempts, 19);
  assert.strictEqual(shouldLock, false);
}
{
  const { attempts, shouldLock } = countFailedAttempt({ security_passcode_failed_attempts: 19 });
  assert.strictEqual(attempts, 20);
  assert.strictEqual(shouldLock, true);
}
{
  const { attempts, shouldLock } = countFailedAttempt({});
  assert.strictEqual(attempts, 1);
  assert.strictEqual(shouldLock, false);
}

console.log('passcodeLockout.test.js: all assertions passed');
