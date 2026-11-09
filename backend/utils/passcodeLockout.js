// Shared Security Passcode lockout policy.
//
// The same thresholds and the same "is this account locked right now" math are
// needed in two places: the passcode routes (unlock / change) and the guard
// that protects destructive actions (trash purge). Keeping them here means the
// two paths can never disagree about when an account is locked.
//
// Covered by tests/passcodeLockout.test.js.

// Failed-attempt lockout policy: 20 incorrect attempts lock the account for
// 15 minutes, tracked per account in the database so the lockout survives a
// backend restart.
const MAX_FAILED_ATTEMPTS = 20;
const LOCKOUT_MINUTES = 15;
const LOCKOUT_MESSAGE = 'Too many Security Passcode attempts. Please wait 15 minutes and try again.';

// How far the lockout is from expiring right now. An expired lockout counts
// as unlocked — the caller resets the counters when it next verifies.
function getLockoutInfo(row, now = new Date()) {
  const until = row?.security_passcode_locked_until
    ? new Date(row.security_passcode_locked_until)
    : null;
  if (!until || Number.isNaN(until.getTime()) || until.getTime() <= now.getTime()) {
    return { locked: false, lockedUntil: null, remainingSeconds: 0 };
  }
  return {
    locked: true,
    lockedUntil: until,
    remainingSeconds: Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 1000)),
  };
}

// The attempt count after one more failure, and whether it tips into a lock.
// Pure: callers that write the count must use recordFailedAttempt below.
function countFailedAttempt(row) {
  const attempts = (Number(row?.security_passcode_failed_attempts) || 0) + 1;
  return { attempts, shouldLock: attempts >= MAX_FAILED_ATTEMPTS };
}

// Persist one failed attempt atomically and return the resulting lock state.
// One statement does the increment AND the threshold decision, so parallel
// wrong attempts cannot lose updates and outrun the lockout.
async function recordFailedAttempt(db, userId) {
  await db.execute(
    `UPDATE users
        SET security_passcode_failed_attempts = security_passcode_failed_attempts + 1,
            security_passcode_locked_until = IF(
              security_passcode_failed_attempts + 1 >= ?,
              NOW() + INTERVAL ? MINUTE,
              security_passcode_locked_until
            )
      WHERE id = ?`,
    [MAX_FAILED_ATTEMPTS, LOCKOUT_MINUTES, userId]
  );

  const [rows] = await db.execute(
    'SELECT security_passcode_failed_attempts, security_passcode_locked_until FROM users WHERE id = ?',
    [userId]
  );
  return {
    attempts: Number(rows[0]?.security_passcode_failed_attempts) || 0,
    lockout: getLockoutInfo(rows[0]),
  };
}

module.exports = {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MINUTES,
  LOCKOUT_MESSAGE,
  getLockoutInfo,
  countFailedAttempt,
  recordFailedAttempt,
};
