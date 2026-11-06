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

const router = express.Router();
const log = createLogger('security_passcode');

const MIN_LENGTH = 6;
const MAX_LENGTH = 32;
const MIN_AUTO_LOCK_MINUTES = 1;
const MAX_AUTO_LOCK_MINUTES = 120;
const DEFAULT_AUTO_LOCK_MINUTES = 5;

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
  return {
    hasPasscode: Boolean(row?.security_passcode_hash),
    automaticLockEnabled: row ? row.automatic_lock_enabled === 1 || row.automatic_lock_enabled === true : true,
    automaticLockMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : DEFAULT_AUTO_LOCK_MINUTES,
    updatedAt: row?.security_passcode_updated_at || null,
  };
}

router.get('/security-passcode', requireSession, async (req, res, next) => {
  try {
    const row = await readPasscodeRow(req.user.id);
    if (!row) return res.status(404).json({ error: 'Account not found.' });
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

    const matches = await bcrypt.compare(passcode, row.security_passcode_hash);
    if (!matches) {
      log.warn('security_passcode_rejected', { id: req.user.id });
      return res.status(401).json({ error: 'Incorrect Security Passcode. Please try again.' });
    }

    return res.json({ valid: true });
  } catch (err) {
    return next(err);
  }
});

router.put('/security-passcode', requireSession, changeLimiter, async (req, res, next) => {
  try {
    const currentPasscode = String(req.body?.currentPasscode ?? '');
    const newPasscode = String(req.body?.newPasscode ?? '');

    const row = await readPasscodeRow(req.user.id);
    if (!row?.security_passcode_hash) {
      return res.status(409).json({ error: 'No Security Passcode is registered for this account.' });
    }

    const currentMatches = await bcrypt.compare(currentPasscode, row.security_passcode_hash);
    if (!currentMatches) {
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
          SET security_passcode_hash = ?, security_passcode_updated_at = NOW(), updated_at = NOW()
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
