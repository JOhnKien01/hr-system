// Shared Security Passcode lockout policy.
//
// One account-level state machine for the unlock screen, the passcode-change
// endpoint and the guard that protects destructive actions. Five consecutive
// wrong attempts trigger a lockout; expiry clears the attempts but KEEPS the
// escalation level, and only a successful verification resets everything.
//
// The counter/lock columns live on the user row, so a refresh, a restart or a
// second browser session cannot bypass them. Parallel failures are counted by
// one conditional UPDATE instead of an absolute write from a stale snapshot.
//
// Covered by tests/passcodeLockout.test.js and
// tests/passcodeProgressiveLockout.test.js.

const { logSystemEvent } = require('./auditLogger');

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATIONS_SECONDS = [30, 60, 300, 900, 1800];
const MAX_LOCK_LEVEL = LOCKOUT_DURATIONS_SECONDS.length;
const LOCKOUT_MESSAGE =
  'Too many incorrect Security Passcode attempts. Please wait and try again.';

// Reused by every successful verification path so they all clear the escalation
// history too — not just the current countdown.
const LOCKOUT_RESET_ASSIGNMENT = [
  'security_passcode_failed_attempts = 0',
  'security_passcode_locked_until = NULL',
  'security_passcode_lock_level = 0',
  'security_passcode_last_lock_duration_seconds = NULL',
].join(', ');

function durationForLevel(level) {
  const value = Number(level);
  if (!Number.isFinite(value) || value < 1) return LOCKOUT_DURATIONS_SECONDS[0];
  const index = Math.min(Math.floor(value), MAX_LOCK_LEVEL) - 1;
  return LOCKOUT_DURATIONS_SECONDS[index];
}

// The express-rate-limit buckets are a request-rate cap, not the progressive
// lockout. Tell the user when this one resets instead of quoting a fixed
// 15-minute lockout that no longer exists.
function formatRetryAfter(seconds) {
  const value = Math.max(0, Math.ceil(Number(seconds) || 0));
  if (value < 60) return `${value}s`;
  const minutes = Math.floor(value / 60);
  const remainder = value % 60;
  return remainder ? `${minutes}m ${remainder}s` : `${minutes}m`;
}

function passcodeRateLimitMessage(req) {
  const resetTime = req?.rateLimit?.resetTime;
  const seconds = resetTime instanceof Date
    ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
    : 15 * 60;
  return { error: `Too many Security Passcode requests. Please wait ${formatRetryAfter(seconds)} before trying again.` };
}

function failedAttemptInfo(row) {
  const attempts = Math.min(
    MAX_FAILED_ATTEMPTS,
    Math.max(0, Number(row?.security_passcode_failed_attempts) || 0)
  );
  return { attempts, remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - attempts) };
}

// How far the lockout is from expiring right now, plus the persistent
// escalation history the UI and audit log need. While unlocked, the remaining
// attempts reflect the current counter; a stale expired timestamp is cleared by
// the next request before it verifies.
function getLockoutInfo(row, now = new Date()) {
  const until = row?.security_passcode_locked_until
    ? new Date(row.security_passcode_locked_until)
    : null;
  const level = Math.min(
    MAX_LOCK_LEVEL,
    Math.max(0, Number(row?.security_passcode_lock_level) || 0)
  );
  const storedDuration = Number(row?.security_passcode_last_lock_duration_seconds);
  const durationSeconds =
    Number.isFinite(storedDuration) && storedDuration > 0
      ? storedDuration
      : level > 0
        ? durationForLevel(level)
        : 0;
  const { attempts } = failedAttemptInfo(row);

  if (!until || Number.isNaN(until.getTime()) || until.getTime() <= now.getTime()) {
    return {
      locked: false,
      lockedUntil: null,
      remainingSeconds: 0,
      level,
      durationSeconds,
      failedAttempts: attempts,
      remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - attempts),
    };
  }

  return {
    locked: true,
    lockedUntil: until,
    remainingSeconds: Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 1000)),
    level,
    durationSeconds,
    failedAttempts: attempts,
    remainingAttempts: 0,
  };
}

// Pure preview of one more failure. Used by tests and by callers that only need
// to explain the next consequence; the database still decides the real write.
function countFailedAttempt(row) {
  const { attempts: current } = failedAttemptInfo(row);
  const attempts = current + 1;
  const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;
  const currentLevel = Math.min(MAX_LOCK_LEVEL, Math.max(0, Number(row?.security_passcode_lock_level) || 0));
  const level = shouldLock ? Math.min(MAX_LOCK_LEVEL, currentLevel + 1) : currentLevel;
  return {
    attempts,
    shouldLock,
    level,
    durationSeconds: shouldLock ? durationForLevel(level) : 0,
  };
}

// Audit rows are system-scoped (no personnel FK). Never pass a passcode here —
// only counts, levels and durations.
async function logPasscodeEvent(action, userId, actor = 'System', details = '') {
  const suffix = details ? `; ${details}` : '';
  await logSystemEvent({
    action,
    actor,
    description: `user=${userId}${suffix}`,
  });
}

// One failed attempt is one conditional UPDATE. The derived table snapshots the
// row's OLD values: MySQL evaluates UPDATE assignments left-to-right, so reading
// the columns directly would let later assignments see values written by earlier
// ones (e.g. the duration would use the already-escalated level). Reading through
// `s.*` keeps every decision on the pre-attempt state. The row lock still makes
// parallel requests count against the latest committed row, so guesses cannot
// be lost or double-escalate the lockout.
const SNAPSHOT_SQL = `SELECT id,
       security_passcode_failed_attempts AS attempts,
       security_passcode_locked_until AS locked_until,
       security_passcode_lock_level AS lock_level,
       security_passcode_last_lock_duration_seconds AS last_duration
  FROM users WHERE id = ?`;
const S_ACTIVE_SQL = '(s.locked_until > NOW() OR s.attempts >= ?)';
const S_SHOULD_LOCK_SQL = '(s.attempts + 1 >= ?)';
const S_NEXT_LEVEL_SQL = 'LEAST(s.lock_level + 1, ?)';
const S_DURATION_SQL = `CASE ${S_NEXT_LEVEL_SQL} ${LOCKOUT_DURATIONS_SECONDS
  .map((seconds, index) => `WHEN ${index + 1} THEN ${seconds}`)
  .join(' ')} ELSE ${LOCKOUT_DURATIONS_SECONDS[MAX_LOCK_LEVEL - 1]} END`;
const RECORD_FAILURE_SQL = `UPDATE users u
  JOIN (${SNAPSHOT_SQL}) s ON s.id = u.id
     SET u.security_passcode_failed_attempts = IF(${S_ACTIVE_SQL}, s.attempts, s.attempts + 1),
         u.security_passcode_lock_level = IF(${S_ACTIVE_SQL}, s.lock_level, IF(${S_SHOULD_LOCK_SQL}, ${S_NEXT_LEVEL_SQL}, s.lock_level)),
         u.security_passcode_locked_until = IF(${S_ACTIVE_SQL}, s.locked_until, IF(${S_SHOULD_LOCK_SQL}, TIMESTAMPADD(SECOND, ${S_DURATION_SQL}, NOW()), s.locked_until)),
         u.security_passcode_last_lock_duration_seconds = IF(${S_ACTIVE_SQL}, s.last_duration, IF(${S_SHOULD_LOCK_SQL}, ${S_DURATION_SQL}, s.last_duration))
   WHERE u.id = ?`;

// Persist one failed attempt atomically. A request that arrives after another
// request already locked the account changes nothing (`affectedRows === 0`), so
// concurrent guesses cannot double-escalate the lockout.
async function recordFailedAttempt(db, userId, actor = 'System', source = 'unlock') {
  const [result] = await db.execute(RECORD_FAILURE_SQL, [
    userId,
    MAX_FAILED_ATTEMPTS,
    MAX_FAILED_ATTEMPTS, MAX_FAILED_ATTEMPTS, MAX_LOCK_LEVEL,
    MAX_FAILED_ATTEMPTS, MAX_FAILED_ATTEMPTS, MAX_LOCK_LEVEL,
    MAX_FAILED_ATTEMPTS, MAX_FAILED_ATTEMPTS, MAX_LOCK_LEVEL,
    userId,
  ]);

  const [rows] = await db.execute(
    `SELECT security_passcode_failed_attempts,
            security_passcode_locked_until,
            security_passcode_lock_level,
            security_passcode_last_lock_duration_seconds
       FROM users WHERE id = ?`,
    [userId]
  );
  const fresh = rows[0] || {};
  const lockout = getLockoutInfo(fresh);
  const counted = result.affectedRows > 0;
  const newlyLocked = counted && lockout.locked;

  await logPasscodeEvent(
    'security_passcode_attempt_failed',
    userId,
    actor,
    `source=${source}; attempts=${lockout.failedAttempts}; counted=${counted}`
  );
  if (newlyLocked) {
    await logPasscodeEvent(
      'security_passcode_lockout_started',
      userId,
      actor,
      `level=${lockout.level}; duration=${lockout.durationSeconds}s`
    );
  }

  return { ...lockout, counted, newlyLocked };
}

// Clears an expired lockout without losing the escalation level. Conditional
// UPDATE means concurrent observers produce exactly one expiration audit row.
async function clearExpiredLockout(db, userId, row, actor = 'System') {
  const [result] = await db.execute(
    `UPDATE users
        SET security_passcode_failed_attempts = 0,
            security_passcode_locked_until = NULL
      WHERE id = ?
        AND security_passcode_locked_until IS NOT NULL
        AND security_passcode_locked_until <= NOW()`,
    [userId]
  );
  if (!result.affectedRows) return false;

  const info = getLockoutInfo(row);
  await logPasscodeEvent(
    'security_passcode_lockout_expired',
    userId,
    actor,
    `level=${info.level}; duration=${info.durationSeconds}s`
  );
  return true;
}

module.exports = {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_DURATIONS_SECONDS,
  MAX_LOCK_LEVEL,
  LOCKOUT_MESSAGE,
  LOCKOUT_RESET_ASSIGNMENT,
  durationForLevel,
  formatRetryAfter,
  passcodeRateLimitMessage,
  getLockoutInfo,
  countFailedAttempt,
  logPasscodeEvent,
  recordFailedAttempt,
  clearExpiredLockout,
};
