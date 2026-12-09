// Server-side re-check of the signed-in user's Security Passcode.
//
// The unlock screen and the confirmation dialogs verify the passcode for UX,
// but a browser is not a trust boundary: a destructive request can be sent
// directly with the session cookie. Every irreversible endpoint therefore
// re-verifies the passcode here, against the bcrypt hash on the user's row.
//
// Failure accounting is shared with the unlock screen (same counter, same
// progressive lockout): a wrong passcode on a destructive action counts exactly
// like a wrong passcode on the lock screen, and a locked account cannot verify
// anywhere.
//
// Returns { ok: true } or { ok: false, status, error, lockedUntil?,
// remainingSeconds?, ... } so callers can answer without throwing.

const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const {
  LOCKOUT_MESSAGE,
  LOCKOUT_RESET_ASSIGNMENT,
  getLockoutInfo,
  clearExpiredLockout,
  recordFailedAttempt,
  logPasscodeEvent,
} = require('./passcodeLockout');

function lockFields(lockout) {
  return {
    lockedUntil: lockout.lockedUntil ? lockout.lockedUntil.toISOString() : null,
    remainingSeconds: lockout.remainingSeconds,
    failedAttempts: lockout.failedAttempts,
    remainingAttempts: lockout.remainingAttempts,
    lockLevel: lockout.level,
    lockoutDurationSeconds: lockout.durationSeconds,
  };
}

function lockedResult(lockout) {
  return {
    ok: false,
    status: 423,
    error: LOCKOUT_MESSAGE,
    ...lockFields(lockout),
  };
}

async function verifySessionPasscode(userId, passcode, db = pool, actor = 'System') {
  const value = typeof passcode === 'string' ? passcode : '';
  if (!value) {
    return { ok: false, status: 400, error: 'Enter your application lock passcode.' };
  }

  const [rows] = await db.execute(
    `SELECT security_passcode_hash,
            security_passcode_failed_attempts,
            security_passcode_locked_until,
            security_passcode_lock_level,
            security_passcode_last_lock_duration_seconds
       FROM users
      WHERE id = ?`,
    [userId]
  );
  const row = rows[0];
  if (!row?.security_passcode_hash) {
    return {
      ok: false,
      status: 409,
      error: 'No Security Passcode is registered for this account.',
    };
  }

  const lockout = getLockoutInfo(row);
  if (lockout.locked) {
    await logPasscodeEvent(
      'security_passcode_attempt_failed',
      userId,
      actor,
      'source=action; counted=false; locked=true'
    );
    return lockedResult(lockout);
  }

  // Expired lockout: the escalation level stays, only this cycle's attempts and
  // stale timestamp are cleared.
  if (row.security_passcode_locked_until) {
    await clearExpiredLockout(db, userId, row, actor);
    row.security_passcode_failed_attempts = 0;
    row.security_passcode_locked_until = null;
  }

  const matches = await bcrypt.compare(value, row.security_passcode_hash);
  if (!matches) {
    const fresh = await recordFailedAttempt(db, userId, actor, 'action');
    if (fresh.locked) return lockedResult(fresh);
    return {
      ok: false,
      status: 401,
      error: 'Incorrect application lock passcode.',
      ...lockFields(fresh),
    };
  }

  await db.execute(
    `UPDATE users SET ${LOCKOUT_RESET_ASSIGNMENT} WHERE id = ?`,
    [userId]
  );
  await logPasscodeEvent('security_passcode_unlock_succeeded', userId, actor, 'source=action');
  return { ok: true };
}

module.exports = { verifySessionPasscode };
