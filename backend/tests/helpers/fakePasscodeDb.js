// Minimal stand-in for the mysql2 pool's execute() when testing the Security
// Passcode lockout. It mirrors the state machine in utils/passcodeLockout.js:
// five wrong attempts, escalating durations, expiry that keeps the level, and
// a full reset only on successful verification/passcode change. Tests use it
// to assert behaviour without a real MySQL server.
const bcrypt = require('bcryptjs');

const DURATIONS = [30, 60, 300, 900, 1800];

function makeFakePasscodeDb(initial = {}) {
  const row = {
    security_passcode_hash: initial.hash === undefined ? bcrypt.hashSync('Secret123', 4) : initial.hash,
    security_passcode_failed_attempts: initial.attempts ?? 0,
    security_passcode_locked_until: initial.lockedUntil ?? null,
    security_passcode_lock_level: initial.lockLevel ?? 0,
    security_passcode_last_lock_duration_seconds: initial.lastDuration ?? null,
    automatic_lock_enabled: 1,
    automatic_lock_minutes: 5,
    password_hash: initial.passwordHash ?? null,
    email: initial.email ?? 'user@example.test',
  };
  const calls = [];

  const isLocked = () =>
    Boolean(row.security_passcode_locked_until && new Date(row.security_passcode_locked_until) > new Date());

  function clearLockout(keepLevel) {
    row.security_passcode_failed_attempts = 0;
    row.security_passcode_locked_until = null;
    if (!keepLevel) {
      row.security_passcode_lock_level = 0;
      row.security_passcode_last_lock_duration_seconds = null;
    }
  }

  async function execute(sql, params = []) {
    calls.push({ sql, params });

    // recordFailedAttempt(): one conditional UPDATE whose params carry the
    // policy constants in a fixed order (see passcodeLockout.js).
    if (sql.includes('UPDATE users u') && sql.includes('JOIN (SELECT')) {
      const maxAttempts = Number(params[1]);
      const maxLevel = Number(params[4]);
      if (!isLocked() && row.security_passcode_failed_attempts < maxAttempts) {
        row.security_passcode_failed_attempts += 1;
        if (row.security_passcode_failed_attempts >= maxAttempts) {
          row.security_passcode_lock_level = Math.min(row.security_passcode_lock_level + 1, maxLevel);
          const duration = DURATIONS[row.security_passcode_lock_level - 1];
          row.security_passcode_last_lock_duration_seconds = duration;
          row.security_passcode_locked_until = new Date(Date.now() + duration * 1000);
        }
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 0 }];
    }

    // The fresh read after recording a failure.
    if (sql.includes('SELECT security_passcode_failed_attempts,')) {
      return [[{ ...row }]];
    }

    // Register / change / reset passcode: always a full lockout reset.
    if (sql.includes('security_passcode_hash = ?')) {
      row.security_passcode_hash = params[0];
      clearLockout(false);
      return [{ affectedRows: 1 }];
    }

    // clearExpiredLockout() (keeps the level) vs LOCKOUT_RESET_ASSIGNMENT.
    if (sql.includes('security_passcode_failed_attempts = 0')) {
      const fullReset = sql.includes('security_passcode_lock_level = 0');
      const expired = row.security_passcode_locked_until && new Date(row.security_passcode_locked_until) <= new Date();
      if (fullReset || expired) {
        clearLockout(!fullReset);
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 0 }];
    }

    if (sql.includes('SELECT security_passcode_hash')) return [[{ ...row }]];
    if (sql.includes('SELECT email FROM users')) return [[{ email: row.email }]];
    // No permission overrides for the stubbed user — role defaults apply.
    if (sql.includes('FROM user_permissions')) return [[]];
    return [{ affectedRows: 1 }];
  }

  return {
    calls,
    row: () => row,
    set: (patch) => Object.assign(row, patch),
    execute,
  };
}

module.exports = { makeFakePasscodeDb, DURATIONS };
