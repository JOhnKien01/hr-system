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
//   PUT  /api/account/security-settings           automatic inactivity lock settings
//
// Every route is session-guarded: the passcode belongs to the signed-in user.

const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { requireSession } = require('../middleware/auth');
const {
  LOCKOUT_MESSAGE,
  getLockoutInfo,
  countFailedAttempt,
  recordFailedAttempt,
} = require('../utils/passcodeLockout');

const router = express.Router();
const log = createLogger('security_passcode');

const MIN_LENGTH = 6;
const MAX_LENGTH = 32;
const MIN_AUTO_LOCK_MINUTES = 1;
const MAX_AUTO_LOCK_MINUTES = 120;
const DEFAULT_AUTO_LOCK_MINUTES = 5;

// Lockout thresholds and the pure lockout helpers live in
// utils/passcodeLockout.js — the same policy also protects destructive
// endpoints (utils/passcodeGuard.js), so both paths must agree.

// DEV ONLY: one account whose passcode attempts never lock out, so the App
// Lock UI can be tested with wrong passcodes. Off unless the env var is set
// (it is not set in .env.example beyond the commented template, and must
// never be set in a deployed environment).
const LOCKOUT_BYPASS_EMAIL = String(process.env.PASSCODE_LOCKOUT_BYPASS_EMAIL || '')
  .trim()
  .toLowerCase();
if (LOCKOUT_BYPASS_EMAIL) {
  log.warn('passcode_lockout_bypass_enabled', {
    email: LOCKOUT_BYPASS_EMAIL,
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
    message: { error: 'Too many Security Passcode attempts. Please wait 15 minutes and try again.' },
  });
}
const verifyLimiter = makePasscodeLimiter(20);
const changeLimiter = makePasscodeLimiter(10);

// ── Lockout state (helpers: utils/passcodeLockout.js) ──

// Same rules the frontend enforces (utils/securityPasscode.js), re-checked
// here because the API is the trust boundary.
function invalidPasscodeReason(value) {
  const passcode = String(value ?? '');
  if (!passcode) return 'Enter a Security Passcode.';
  if (passcode.length < MIN_LENGTH) {
    return `Security Passcode must be at least ${MIN_LENGTH} characters.`;
  }
  if (passcode.length > MAX_LENGTH) {
    return `Security Passcode must be no more than ${MAX_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(passcode) || !/[0-9]/.test(passcode)) {
    return 'Security Passcode must include at least one letter and one number.';
  }
  return null;
}

async function readPasscodeRow(userId) {
  const [rows] = await pool.execute(
    `SELECT security_passcode_hash,
            security_passcode_updated_at,
            security_passcode_failed_attempts,
            security_passcode_locked_until,
            automatic_lock_enabled,
            automatic_lock_minutes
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
    automaticLockEnabled: row ? row.automatic_lock_enabled === 1 || row.automatic_lock_enabled === true : true,
    automaticLockMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_AUTO_LOCK_MINUTES,
    updatedAt: row?.security_passcode_updated_at || null,
    // Server truth for the unlock screen's countdown: the lockout is stored
    // per account, so it survives page refreshes and backend restarts.
    lockedUntil: lockout.lockedUntil ? lockout.lockedUntil.toISOString() : null,
    remainingSeconds: lockout.remainingSeconds,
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
    }
    return res.json(normalizeState(row));
  } catch (err) {
    return next(err);
  }
});

router.post('/security-passcode', requireSession, async (req, res, next) => {
  try {
    const reason = invalidPasscodeReason(req.body?.passcode);
    if (reason) return res.status(400).json({ error: reason });

    const row = await readPasscodeRow(req.user.id);
    if (!row) return res.status(404).json({ error: 'Account not found.' });
    if (row.security_passcode_hash) {
      return res.status(409).json({ error: 'A Security Passcode is already registered for this account.' });
    }

    const hash = await bcrypt.hash(String(req.body.passcode), 10);
    // The hash IS NULL check makes registration single-shot even if two
    // requests race: only the first one writes.
    const [result] = await pool.execute(
      `UPDATE users
          SET security_passcode_hash = ?, security_passcode_updated_at = NOW(), updated_at = NOW()
        WHERE id = ? AND security_passcode_hash IS NULL`,
      [hash, req.user.id]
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
// Lockout policy: MAX_FAILED_ATTEMPTS wrong attempts lock the account for
// LOCKOUT_MINUTES. While locked, requests are rejected BEFORE any passcode
// check — they never count as new attempts and never extend the lockout.
router.post('/security-passcode/verify', requireSession, verifyLimiter, async (req, res, next) => {
  try {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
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
        'UPDATE users SET security_passcode_failed_attempts = 0, security_passcode_locked_until = NULL WHERE id = ?',
        [req.user.id]
      );
      return res.json({ valid: true });
    }

    const lockout = getLockoutInfo(row);
    if (lockout.locked) {
      return res.status(423).json({
        error: LOCKOUT_MESSAGE,
        lockedUntil: lockout.lockedUntil.toISOString(),
        remainingSeconds: lockout.remainingSeconds,
      });
    }
    // Expired lockout: clear it before verifying so attempts restart fresh.
    if (row.security_passcode_locked_until) {
      await pool.execute(
        'UPDATE users SET security_passcode_failed_attempts = 0, security_passcode_locked_until = NULL WHERE id = ?',
        [req.user.id]
      );
      // The row snapshot still carries the pre-clear count; a wrong attempt
      // from here must start from zero, not re-lock instantly.
      row.security_passcode_failed_attempts = 0;
    }

    const matches = await bcrypt.compare(passcode, row.security_passcode_hash);
    if (!matches) {
      // Atomic increment + threshold decision in one statement: writing the
      // count from this request's snapshot would let parallel guesses overwrite
      // each other (a lost update outruns the 20-attempt lockout).
      const { attempts, lockout: freshLockout } = await recordFailedAttempt(pool, req.user.id);
      log.warn('security_passcode_rejected', { id: req.user.id, attempts });

      if (freshLockout.locked) {
        return res.status(423).json({
          error: LOCKOUT_MESSAGE,
          lockedUntil: freshLockout.lockedUntil ? freshLockout.lockedUntil.toISOString() : null,
          remainingSeconds: freshLockout.remainingSeconds,
        });
      }

      return res.status(401).json({ error: 'Incorrect Security Passcode. Please try again.' });
    }

    // Success resets the failure counter and any expired lockout.
    await pool.execute(
      'UPDATE users SET security_passcode_failed_attempts = 0, security_passcode_locked_until = NULL WHERE id = ?',
      [req.user.id]
    );
    return res.json({ valid: true });
  } catch (err) {
    return next(err);
  }
});

// Changing the passcode compares the current one, so it is another guessing
// surface: it honours the same DB-backed lockout as /verify. A locked account
// is rejected BEFORE the comparison and never extends the lockout; a wrong
// current passcode counts toward the same counter; a successful change clears
// the counter and any expired lockout.
router.put('/security-passcode', requireSession, changeLimiter, async (req, res, next) => {
  try {
    const currentPasscode = String(req.body?.currentPasscode ?? '');
    const newPasscode = String(req.body?.newPasscode ?? '');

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
        return res.status(423).json({
          error: LOCKOUT_MESSAGE,
          lockedUntil: lockout.lockedUntil.toISOString(),
          remainingSeconds: lockout.remainingSeconds,
        });
      }
      // Expired lockout: clear it so this attempt starts from zero.
      if (row.security_passcode_locked_until) {
        await pool.execute(
          'UPDATE users SET security_passcode_failed_attempts = 0, security_passcode_locked_until = NULL WHERE id = ?',
          [req.user.id]
        );
        row.security_passcode_failed_attempts = 0;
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

      const { attempts, lockout } = await recordFailedAttempt(pool, req.user.id);
      log.warn('security_passcode_change_rejected', { id: req.user.id, attempts });

      if (lockout.locked) {
        return res.status(423).json({
          error: LOCKOUT_MESSAGE,
          lockedUntil: lockout.lockedUntil.toISOString(),
          remainingSeconds: lockout.remainingSeconds,
        });
      }

      return res.status(401).json({
        error: 'Current Security Passcode is incorrect.',
        field: 'current',
      });
    }

    const reason = invalidPasscodeReason(newPasscode);
    if (reason) return res.status(400).json({ error: reason, field: 'new' });
    if (currentPasscode === newPasscode) {
      return res.status(400).json({
        error: 'New Security Passcode must be different from the current one.',
        field: 'new',
      });
    }

    const hash = await bcrypt.hash(newPasscode, 10);
    await pool.execute(
      `UPDATE users
          SET security_passcode_hash = ?,
              security_passcode_updated_at = NOW(),
              security_passcode_failed_attempts = 0,
              security_passcode_locked_until = NULL,
              updated_at = NOW()
        WHERE id = ?`,
      [hash, req.user.id]
    );

    log.info('security_passcode_changed', { id: req.user.id });
    return res.json({ message: 'Security Passcode updated.' });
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

module.exports = router;

// Exported for tests/passcodeLockout.test.js (pure helpers; the router
// itself is unchanged for the app).
module.exports.getLockoutInfo = getLockoutInfo;
module.exports.countFailedAttempt = countFailedAttempt;
