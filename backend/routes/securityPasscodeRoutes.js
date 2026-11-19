// routes/securityPasscodeRoutes.js
//
// Per-user Security Passcode — the application unlock passcode that is
// separate from the account password. The passcode is stored as a bcrypt hash
// on the users row; the plaintext never reaches the database, a log line, or a
// response body.
//
//   GET  /api/account/security-passcode           status + lock settings
//   POST /api/account/security-passcode           register the first passcode
//   POST /api/account/security-passcode/verify    unlock / confirm destructive actions
//   PUT  /api/account/security-passcode           change an existing passcode
//   POST /api/account/security-passcode/reset     recover a forgotten passcode
//                                                 (proves identity with the
//                                                  account password)
//   PUT  /api/account/security-settings           automatic inactivity lock settings
//
// Every route is session-guarded: the passcode belongs to the signed-in user.

const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { requireSession } = require('../middleware/auth');
const { resolveAuditActor } = require('../utils/auditActor');
const {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_MESSAGE,
  LOCKOUT_RESET_ASSIGNMENT,
  getLockoutInfo,
  countFailedAttempt,
  durationForLevel,
  passcodeRateLimitMessage,
  clearExpiredLockout,
  recordFailedAttempt,
  logPasscodeEvent,
} = require('../utils/passcodeLockout');
// Alphanumeric passcode policy (8–32 chars, letter + number, no trivial
// values) — one definition, mirrored for UX in
// frontend/src/utils/securityPasscode.js.
const { invalidPasscodeReason } = require('../utils/passcodePolicy');

const router = express.Router();
const log = createLogger('security_passcode');
const MIN_AUTO_LOCK_MINUTES = 1;
const MAX_AUTO_LOCK_MINUTES = 120;
const DEFAULT_AUTO_LOCK_MINUTES = 5;

// Lockout thresholds and the pure lockout helpers live in
// utils/passcodeLockout.js — the same policy also protects destructive
// endpoints (utils/passcodeGuard.js), so both paths must agree.

// DEV ONLY: one account whose passcode attempts never lock out, so the App
// Lock UI can be tested with wrong passcodes. Off unless the env var is set
// (it is not set in .env.example beyond the commented template, and must
// never be set in a deployed environment). Gated on NODE_ENV !== 'production':
// outside dev the value is ignored, and setting it is a fatal startup error.
const rawBypassEmail = String(process.env.PASSCODE_LOCKOUT_BYPASS_EMAIL || '')
  .trim()
  .toLowerCase();
if (rawBypassEmail && process.env.NODE_ENV === 'production') {
  throw new Error(
    'PASSCODE_LOCKOUT_BYPASS_EMAIL must not be set when NODE_ENV is "production". Remove it from the environment before starting.'
  );
}
const LOCKOUT_BYPASS_EMAIL = process.env.NODE_ENV === 'production' ? '' : rawBypassEmail;
if (LOCKOUT_BYPASS_EMAIL) {
  log.warn('passcode_lockout_bypass_enabled', {
    note: 'DEV ONLY — remove PASSCODE_LOCKOUT_BYPASS_EMAIL before deploying',
  });
}

async function isLockoutBypassed(userId) {
  if (!LOCKOUT_BYPASS_EMAIL) return false;
  const [rows] = await pool.execute('SELECT email FROM users WHERE id = ?', [userId]);
  return String(rows[0]?.email || '').trim().toLowerCase() === LOCKOUT_BYPASS_EMAIL;
}

// Per-account buckets (not per-IP): coworkers behind one office router share a
// public address, so an IP bucket would let one person's wrong attempts lock
// out everyone else. Each request here is already tied to a session user.
function makePasscodeLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => String(req.user?.id ?? 'anonymous'),
    message: passcodeRateLimitMessage,
  });
}
const verifyLimiter = makePasscodeLimiter(20);
const changeLimiter = makePasscodeLimiter(10);
// Recovery compares the ACCOUNT PASSWORD, so it is a password-guessing surface
// on an already-authenticated session: a tight per-user bucket, and no email
// link (the user is signed in — the password is the root credential).
const resetLimiter = makePasscodeLimiter(5);
// First-time registration has no existing passcode to verify, but it is still
// a write endpoint an authenticated session can hammer — bound it per user
// (audit #33).
const registerPasscodeLimiter = makePasscodeLimiter(10);

// ── Lockout state (helpers: utils/passcodeLockout.js) ──

// The passcode's rule check lives in utils/passcodePolicy.js (same rules the
// frontend mirrors), re-applied here because the API is the trust boundary.
// A passcode may not be the account's own login password: the two are meant
// to be separate credentials, and reuse would make the lighter passcode a
// shortcut to the login secret.

async function readPasscodeRow(userId) {
  const [rows] = await pool.execute(
    `SELECT security_passcode_hash,
            security_passcode_updated_at,
            security_passcode_failed_attempts,
            security_passcode_locked_until,
            security_passcode_lock_level,
            security_passcode_last_lock_duration_seconds,
            automatic_lock_enabled,
            automatic_lock_minutes,
            security_passcode_type,
            password_hash
       FROM users
      WHERE id = ?`,
    [userId]
  );
  return rows[0] || null;
}

function normalizeState(row) {
  const minutes = Number(row?.automatic_lock_minutes);
  const lockout = getLockoutInfo(row);
  return {
    hasPasscode: Boolean(row?.security_passcode_hash),
    passcodeType: row?.security_passcode_type || 'alphanumeric',
    automaticLockEnabled: row ? row.automatic_lock_enabled === 1 || row.automatic_lock_enabled === true : true,
    automaticLockMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_AUTO_LOCK_MINUTES,
    updatedAt: row?.security_passcode_updated_at || null,
    // Server truth for the unlock screen's countdown: the lockout is stored
    // per account, so it survives page refreshes and backend restarts.
    lockedUntil: lockout.lockedUntil ? lockout.lockedUntil.toISOString() : null,
    remainingSeconds: lockout.remainingSeconds,
    failedAttempts: lockout.failedAttempts,
    remainingAttempts: lockout.remainingAttempts,
    lockLevel: lockout.level,
    lockoutDurationSeconds: lockout.durationSeconds,
  };
}

function lockResponse(lockout) {
  return {
    error: LOCKOUT_MESSAGE,
    lockedUntil: lockout.lockedUntil ? lockout.lockedUntil.toISOString() : null,
    remainingSeconds: lockout.remainingSeconds,
    failedAttempts: lockout.failedAttempts,
    remainingAttempts: lockout.remainingAttempts,
    lockLevel: lockout.level,
    lockoutDurationSeconds: lockout.durationSeconds,
  };
}

router.get('/security-passcode', requireSession, async (req, res, next) => {
  try {
    const row = await readPasscodeRow(req.user.id);
    if (!row) return res.status(404).json({ error: 'Account not found.' });
    // A bypassed dev account never reports a lockout, so the countdown UI
    // can't disable its controls.
    if (await isLockoutBypassed(req.user.id)) {
      row.security_passcode_locked_until = null;
    } else {
      const cleared = await clearExpiredLockout(
        pool,
        req.user.id,
        row,
        resolveAuditActor(req.user)
      );
      if (cleared) {
        row.security_passcode_failed_attempts = 0;
        row.security_passcode_locked_until = null;
      }
    }
    return res.json(normalizeState(row));
  } catch (err) {
    return next(err);
  }
});

router.post('/security-passcode', requireSession, registerPasscodeLimiter, async (req, res, next) => {
  try {
    const type = req.body?.type === 'pin' ? 'pin' : 'alphanumeric';
    const reason = invalidPasscodeReason(req.body?.passcode, type);
    if (reason) return res.status(400).json({ error: reason });

    const row = await readPasscodeRow(req.user.id);
    if (!row) return res.status(404).json({ error: 'Account not found.' });
    if (row.security_passcode_hash) {
      return res.status(409).json({ error: 'A Security Passcode is already registered for this account.' });
    }

    // Separate credentials: the passcode must not be the login password.
    if (row.password_hash && (await bcrypt.compare(String(req.body.passcode), row.password_hash))) {
      return res.status(400).json({
        error: 'Security Passcode must be different from your account password.',
      });
    }

    const hash = await bcrypt.hash(String(req.body.passcode), 10);
    // The hash IS NULL check makes registration single-shot even if two
    // requests race: only the first one writes.
    const [result] = await pool.execute(
      `UPDATE users
          SET security_passcode_hash = ?, security_passcode_type = ?, security_passcode_updated_at = NOW(),
              ${LOCKOUT_RESET_ASSIGNMENT}, updated_at = NOW()
        WHERE id = ? AND security_passcode_hash IS NULL`,
      [hash, type, req.user.id]
    );
    if (result.affectedRows === 0) {
      return res.status(409).json({ error: 'A Security Passcode is already registered for this account.' });
    }

    log.info('security_passcode_registered', { id: req.user.id });
    return res.status(201).json({ message: 'Security Passcode registered.', hasPasscode: true });
  } catch (err) {
    return next(err);
  }
});

// Verifies the passcode for the session's own account. Used by the unlock
// screen and by the destructive-action confirmation dialogs.
//
// Lockout policy: MAX_FAILED_ATTEMPTS consecutive wrong attempts start a
// progressively longer lockout (30s → 1m → 5m → 15m → 30m). While locked,
// requests are rejected BEFORE any passcode check — they never count as new
// attempts and never extend the lockout. Expiry clears only the current cycle;
// a successful verification clears the escalation history too.
router.post('/security-passcode/verify', requireSession, verifyLimiter, async (req, res, next) => {
  try {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const actor = resolveAuditActor(req.user);
    if (!passcode) {
      return res.status(400).json({ error: 'Enter your Security Passcode.' });
    }

    const row = await readPasscodeRow(req.user.id);
    if (!row?.security_passcode_hash) {
      return res.status(409).json({ error: 'No Security Passcode is registered for this account.' });
    }

    // Dev-only bypass (PASSCODE_LOCKOUT_BYPASS_EMAIL): this account never
    // accumulates failures or locks out. The passcode itself is still
    // compared — only the lockout accounting is skipped. Any lockout recorded
    // before the bypass was enabled is cleared so it can't reappear if the
    // env var is ever removed.
    if (await isLockoutBypassed(req.user.id)) {
      const bypassMatches = await bcrypt.compare(passcode, row.security_passcode_hash);
      if (!bypassMatches) {
        return res.status(401).json({ error: 'Incorrect Security Passcode. Please try again.' });
      }
      await pool.execute(
        `UPDATE users SET ${LOCKOUT_RESET_ASSIGNMENT} WHERE id = ?`,
        [req.user.id]
      );
      return res.json({ valid: true });
    }

    const lockout = getLockoutInfo(row);
    if (lockout.locked) {
      await logPasscodeEvent(
        'security_passcode_attempt_failed',
        req.user.id,
        actor,
        'source=unlock; counted=false; locked=true'
      );
      return res.status(423).json(lockResponse(lockout));
    }
    // Expired lockout: clear it before verifying so attempts restart fresh,
    // but keep the escalation level so the next lockout is longer.
    if (row.security_passcode_locked_until) {
      const cleared = await clearExpiredLockout(pool, req.user.id, row, actor);
      if (cleared) {
        row.security_passcode_failed_attempts = 0;
        row.security_passcode_locked_until = null;
      }
    }

    const matches = await bcrypt.compare(passcode, row.security_passcode_hash);
    if (!matches) {
      // One conditional UPDATE increments, decides the threshold and escalates
      // under the row's current values, so parallel guesses cannot lose counts
      // or double-escalate the lockout.
      const fresh = await recordFailedAttempt(pool, req.user.id, actor, 'unlock');
      log.warn('security_passcode_rejected', { id: req.user.id, attempts: fresh.failedAttempts });

      if (fresh.locked) return res.status(423).json(lockResponse(fresh));

      return res.status(401).json({
        error: 'Incorrect Security Passcode. Please try again.',
        failedAttempts: fresh.failedAttempts,
        remainingAttempts: fresh.remainingAttempts,
        lockLevel: fresh.level,
      });
    }

    // Success resets the failure counter, the countdown AND the escalation level.
    await pool.execute(
      `UPDATE users SET ${LOCKOUT_RESET_ASSIGNMENT} WHERE id = ?`,
      [req.user.id]
    );
    await logPasscodeEvent('security_passcode_unlock_succeeded', req.user.id, actor, 'source=unlock');
    return res.json({
      valid: true,
      failedAttempts: 0,
      remainingAttempts: MAX_FAILED_ATTEMPTS,
      lockLevel: 0,
    });
  } catch (err) {
    return next(err);
  }
});

// Changing the passcode compares the current one, so it is another guessing
// surface: it honours the same DB-backed lockout as /verify. A locked account
// is rejected BEFORE the comparison and never extends the lockout; a wrong
// current passcode counts toward the same counter; a successful change clears
// the counter and the escalation history.
router.put('/security-passcode', requireSession, changeLimiter, async (req, res, next) => {
  try {
    const currentPasscode = String(req.body?.currentPasscode ?? '');
    const newPasscode = String(req.body?.newPasscode ?? '');
    const actor = resolveAuditActor(req.user);

    const row = await readPasscodeRow(req.user.id);
    if (!row?.security_passcode_hash) {
      return res.status(409).json({ error: 'No Security Passcode is registered for this account.' });
    }

    // Same dev-only bypass as /verify: the passcode is still compared, only
    // the lockout accounting is skipped.
    const bypassLockout = await isLockoutBypassed(req.user.id);

    if (!bypassLockout) {
      const lockout = getLockoutInfo(row);
      if (lockout.locked) {
        await logPasscodeEvent(
          'security_passcode_attempt_failed',
          req.user.id,
          actor,
          'source=change; counted=false; locked=true'
        );
        return res.status(423).json(lockResponse(lockout));
      }
      // Expired lockout: clear it so this attempt starts from zero, keeping the
      // escalation level for the next lockout.
      if (row.security_passcode_locked_until) {
        const cleared = await clearExpiredLockout(pool, req.user.id, row, actor);
        if (cleared) {
          row.security_passcode_failed_attempts = 0;
          row.security_passcode_locked_until = null;
        }
      }
    }

    const currentMatches = await bcrypt.compare(currentPasscode, row.security_passcode_hash);
    if (!currentMatches) {
      if (bypassLockout) {
        return res.status(401).json({
          error: 'Current Security Passcode is incorrect.',
          field: 'current',
        });
      }

      const fresh = await recordFailedAttempt(pool, req.user.id, actor, 'change');
      log.warn('security_passcode_change_rejected', { id: req.user.id, attempts: fresh.failedAttempts });

      if (fresh.locked) return res.status(423).json(lockResponse(fresh));

      return res.status(401).json({
        error: 'Current Security Passcode is incorrect.',
        field: 'current',
        failedAttempts: fresh.failedAttempts,
        remainingAttempts: fresh.remainingAttempts,
        lockLevel: fresh.level,
      });
    }

    const type = req.body?.type === 'pin' ? 'pin' : req.body?.type === 'alphanumeric' ? 'alphanumeric' : (row.security_passcode_type || 'alphanumeric');
    const reason = invalidPasscodeReason(newPasscode, type);
    if (reason) return res.status(400).json({ error: reason, field: 'new' });
    if (currentPasscode === newPasscode) {
      return res.status(400).json({
        error: 'New Security Passcode must be different from the current one.',
        field: 'new',
      });
    }
    if (row.password_hash && (await bcrypt.compare(newPasscode, row.password_hash))) {
      return res.status(400).json({
        error: 'Security Passcode must be different from your account password.',
        field: 'new',
      });
    }

    const hash = await bcrypt.hash(newPasscode, 10);
    await pool.execute(
      `UPDATE users
          SET security_passcode_hash = ?,
              security_passcode_type = ?,
              security_passcode_updated_at = NOW(),
              ${LOCKOUT_RESET_ASSIGNMENT},
              updated_at = NOW()
        WHERE id = ?`,
      [hash, type, req.user.id]
    );

    log.info('security_passcode_changed', { id: req.user.id });
    return res.json({ message: 'Security Passcode updated.' });
  } catch (err) {
    return next(err);
  }
});

// Recovering a forgotten passcode ("Forgot Passcode?" on the lock screen).
//
// The signed-in user proves who they are with the ACCOUNT PASSWORD — the
// credential they signed in with — and replaces the passcode in one step. No
// email/link is involved: the session already exists, and the account password
// is the root credential, so this cannot unlock anything the user could not
// already reach by signing in again. Rate-limited per user (resetLimiter)
// because it compares a password, and it deliberately ignores the passcode
// lockout: recovering FROM a lockout is one of its purposes.
router.post('/security-passcode/reset', requireSession, resetLimiter, async (req, res, next) => {
  try {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const newPasscode = String(req.body?.newPasscode ?? '');

    if (!password) {
      return res.status(400).json({ error: 'Enter your account password.', field: 'password' });
    }

    const row = await readPasscodeRow(req.user.id);
    if (!row) return res.status(404).json({ error: 'Account not found.' });

    // Compare even when the hash is missing (a placeholder keeps the timing
    // flat), so this endpoint does not reveal which accounts have a password.
    const compareTarget =
      row.password_hash || '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
    const passwordMatches = await bcrypt.compare(password, compareTarget);
    if (!row.password_hash || !passwordMatches) {
      log.warn('security_passcode_reset_rejected', { id: req.user.id });
      return res.status(401).json({ error: 'Incorrect account password.', field: 'password' });
    }

    const type = req.body?.type === 'pin' ? 'pin' : req.body?.type === 'alphanumeric' ? 'alphanumeric' : (row.security_passcode_type || 'alphanumeric');
    const reason = invalidPasscodeReason(newPasscode, type);
    if (reason) return res.status(400).json({ error: reason, field: 'new' });

    // The two credentials stay separate: a passcode equal to the login
    // password would turn the lighter lock into a shortcut to the root secret.
    if (await bcrypt.compare(newPasscode, row.password_hash)) {
      return res.status(400).json({
        error: 'Security Passcode must be different from your account password.',
        field: 'new',
      });
    }

    const hash = await bcrypt.hash(newPasscode, 10);
    await pool.execute(
      `UPDATE users
          SET security_passcode_hash = ?,
              security_passcode_type = ?,
              security_passcode_updated_at = NOW(),
              ${LOCKOUT_RESET_ASSIGNMENT},
              updated_at = NOW()
        WHERE id = ?`,
      [hash, type, req.user.id]
    );

    log.info('security_passcode_reset', { id: req.user.id });
    return res.json({ message: 'Security Passcode reset.', hasPasscode: true });
  } catch (err) {
    return next(err);
  }
});

router.put('/security-settings', requireSession, async (req, res, next) => {
  try {
    const enabled = req.body?.automaticLockEnabled;
    const minutes = Number(req.body?.automaticLockMinutes);

    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ error: 'automaticLockEnabled must be true or false.' });
    }
    if (!Number.isFinite(minutes) || minutes < MIN_AUTO_LOCK_MINUTES || minutes > MAX_AUTO_LOCK_MINUTES) {
      return res.status(400).json({
        error: `Lock time must be between ${MIN_AUTO_LOCK_MINUTES} and ${MAX_AUTO_LOCK_MINUTES} minutes.`,
      });
    }

    const rounded = Math.round(minutes);
    await pool.execute(
      `UPDATE users
          SET automatic_lock_enabled = ?, automatic_lock_minutes = ?, updated_at = NOW()
        WHERE id = ?`,
      [enabled ? 1 : 0, rounded, req.user.id]
    );

    log.info('security_settings_updated', { id: req.user.id, enabled, minutes: rounded });
    return res.json({
      message: 'Application Lock Settings saved.',
      automaticLockEnabled: enabled,
      automaticLockMinutes: rounded,
    });
  } catch (err) {
    return next(err);
  }
});

// Change the active lock type. Switching type clears any existing passcode
// (the two types have incompatible validation), so the user re-registers.
router.put('/security-passcode/type', requireSession, async (req, res, next) => {
  try {
    const type = req.body?.type === 'pin' ? 'pin' : 'alphanumeric';
    await pool.execute(
      `UPDATE users
          SET security_passcode_type = ?,
              security_passcode_hash = NULL,
              security_passcode_updated_at = NULL,
              ${LOCKOUT_RESET_ASSIGNMENT},
              updated_at = NOW()
        WHERE id = ?`,
      [type, req.user.id]
    );
    log.info('security_passcode_type_changed', { id: req.user.id, type });
    return res.json({ message: 'Lock type updated.', passcodeType: type, hasPasscode: false });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;

// Exported for tests/passcodeLockout.test.js (pure helpers; the router
// itself is unchanged for the app).
module.exports.getLockoutInfo = getLockoutInfo;
module.exports.countFailedAttempt = countFailedAttempt;
module.exports.durationForLevel = durationForLevel;
module.exports.invalidPasscodeReason = invalidPasscodeReason;
