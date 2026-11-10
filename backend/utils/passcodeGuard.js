// Server-side re-check of the signed-in user's Security Passcode.
//
// The unlock screen and the confirmation dialogs verify the passcode for UX,
// but a browser is not a trust boundary: a destructive request can be sent
// directly with the session cookie. Every irreversible endpoint therefore
// re-verifies the passcode here, against the bcrypt hash on the user's row.
//
// Failure accounting is shared with the unlock screen (same counter, same
// lockout): a wrong passcode on a destructive action counts exactly like a
// wrong passcode on the lock screen, and a locked account cannot verify
// anywhere.
//
// Returns { ok: true } or { ok: false, status, error, lockedUntil?,
// remainingSeconds? } so callers can answer without throwing.

const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { createLogger } = require('./logger');
const {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MINUTES,
  LOCKOUT_MESSAGE,
  getLockoutInfo,
} = require('./passcodeLockout');

const log = createLogger('passcode_guard');

function lockedResult(lockout) {
  return {
    ok: false,
    status: 423,
    error: LOCKOUT_MESSAGE,
    lockedUntil: lockout.lockedUntil ? lockout.lockedUntil.toISOString() : null,
    remainingSeconds: lockout.remainingSeconds,
  };
}

async function verifySessionPasscode(userId, passcode, db = pool) {
  const value = typeof passcode === 'string' ? passcode : '';
  if (!value) {
    return { ok: false, status: 400, error: 'Enter your Security Passcode.' };
  }

  const [rows] = await db.execute(
    `SELECT security_passcode_hash,
            security_passcode_failed_attempts,
            security_passcode_locked_until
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
  if (lockout.locked) return lockedResult(lockout);

  // Expired lockout: clear it before verifying so attempts restart fresh.
  if (row.security_passcode_locked_until) {
    await db.execute(
      'UPDATE users SET security_passcode_failed_attempts = 0, security_passcode_locked_until = NULL WHERE id = ?',
      [userId]
    );
  }

  const matches = await bcrypt.compare(value, row.security_passcode_hash);
  if (!matches) {
    // One statement does the increment AND the threshold decision, so parallel
    // wrong attempts cannot overwrite each other's count (a lost update would
    // let an attacker outrun the 20-attempt lockout).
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

    const [fresh] = await db.execute(
      `SELECT security_passcode_failed_attempts, security_passcode_locked_until
         FROM users WHERE id = ?`,
      [userId]
    );
    const freshLockout = getLockoutInfo(fresh[0]);
    if (freshLockout.locked) {
      log.warn('passcode_action_locked', { userId });
      return lockedResult(freshLockout);
    }
    log.warn('passcode_action_rejected', { userId });
    return { ok: false, status: 401, error: 'Incorrect Security Passcode.' };
  }

  await db.execute(
    'UPDATE users SET security_passcode_failed_attempts = 0, security_passcode_locked_until = NULL WHERE id = ?',
    [userId]
  );
  return { ok: true };
}

module.exports = { verifySessionPasscode };
