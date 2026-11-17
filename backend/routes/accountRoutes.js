// routes/accountRoutes.js
//
// Account Settings endpoints that the frontend already calls
// (frontend/src/api/accountApi.js and loginEmailApi.js):
//
//   POST /api/account/update-profile        profile fields + currentPassword
//   POST /api/account/change-password       currentPassword + newPassword
//   POST /api/account/request-email-change  newEmail  -> 202, verification sent
//   GET  /api/account/confirm-email-change  ?token=... -> applies the change
//
// The login email is an authentication identity, so it never travels through
// update-profile — see docs/login-email-change-contract.md.

const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { logSystemEvent } = require('../utils/auditLogger');
const { lanHost, refreshLanAddress } = require('../utils/appUrl');
const { sendEmailChangeVerification } = require('../utils/mailer');
const { destroyUserSessions } = require('../utils/sessionStore');
const { resolveEffectivePicture } = require('../utils/avatar');
const {
  validEmail,
  invalidPasswordReason,
  createToken,
  sanitizeUser,
  requireSession,
  verifyAccountPassword,
} = require('../middleware/auth');

const router = express.Router();
const log = createLogger('account');

const EMAIL_CHANGE_TTL_MINUTES = 60;

const emailChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many email change requests. Try again later.' },
});

function text(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

// One shared bcrypt rule with the Trash Bin purge (middleware/auth.js), so
// the same password works the same way on both paths.
async function verifyCurrentPassword(req, res) {
  const check = await verifyAccountPassword(req.user, req.body?.currentPassword);
  if (!check.ok) {
    res.status(check.status).json({ error: check.error });
    return false;
  }
  return true;
}

router.post('/update-profile', requireSession, async (req, res, next) => {
  try {
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'email')) {
      return res.status(400).json({
        error: 'Use the login email change flow to change your email.',
      });
    }
    if (!(await verifyCurrentPassword(req, res))) return undefined;

    const firstName = text(req.body.firstName, 100);
    const middleName = text(req.body.middleName, 100);
    const lastName = text(req.body.lastName, 100);
    const userName = text(req.body.userName, 100);
    const phone = text(req.body.phone, 30);
    const position = text(req.body.position, 150);
    const office = text(req.body.office, 150);
    const name = [firstName, middleName, lastName].filter(Boolean).join(' ') || req.user.name;

    await pool.execute(
      `UPDATE users
          SET first_name = ?, middle_name = ?, last_name = ?, user_name = ?,
              phone = ?, position = ?, office = ?, name = ?, updated_at = NOW()
        WHERE id = ?`,
      [firstName, middleName, lastName, userName, phone, position, office, name, req.user.id]
    );

    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.id]);
    log.info('profile_updated', { id: req.user.id });
    return res.json(sanitizeUser(rows[0]));
  } catch (err) {
    return next(err);
  }
});

// Preferences (theme etc.) — stored in users.preferences JSON.
router.get('/preferences', requireSession, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT preferences FROM users WHERE id = ?', [req.user.id]);
    const prefs = rows[0]?.preferences;
    let parsed = null;
    if (prefs) {
      try {
        parsed = typeof prefs === 'string' ? JSON.parse(prefs) : prefs;
      } catch {
        parsed = null;
      }
    }
    return res.json({ preferences: parsed });
  } catch (err) {
    return next(err);
  }
});

router.put('/preferences', requireSession, async (req, res, next) => {
  try {
    const prefs = req.body?.preferences;
    if (prefs !== null && (typeof prefs !== 'object' || Array.isArray(prefs))) {
      return res.status(400).json({ error: 'preferences must be an object or null.' });
    }
    await pool.execute(
      'UPDATE users SET preferences = ?, updated_at = NOW() WHERE id = ?',
      [prefs === null ? null : JSON.stringify(prefs), req.user.id]
    );
    log.info('preferences_updated', { id: req.user.id });
    return res.json({ message: 'Preferences saved.', preferences: prefs });
  } catch (err) {
    return next(err);
  }
});

router.post('/change-password', requireSession, async (req, res, next) => {
  try {
    const newPassword = String(req.body?.newPassword || '');
    const reason = invalidPasswordReason(newPassword);
    if (reason) return res.status(400).json({ error: reason });
    if (!(await verifyCurrentPassword(req, res))) return undefined;
    if (String(req.body.currentPassword) === newPassword) {
      return res.status(400).json({ error: 'New password must be different.' });
    }

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.execute(
      'UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?',
      [hash, req.user.id]
    );

    // A new password invalidates every session established with the old one.
    // The caller's own browser stays signed in; every other device must sign
    // in again (otherwise a stolen session survives the password change).
    const revoked = await destroyUserSessions(req.user.id, { exceptSessionId: req.sessionID });

    log.info('password_changed', { id: req.user.id, sessionsRevoked: revoked });
    return res.json({ message: 'Password updated. Other devices have been signed out.' });
  } catch (err) {
    return next(err);
  }
});

router.post('/request-email-change', requireSession, emailChangeLimiter, async (req, res, next) => {
  try {
    const newEmail = text(req.body?.newEmail, 255).toLowerCase();
    if (!validEmail(newEmail)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (newEmail === String(req.user.email || '').toLowerCase()) {
      return res.status(400).json({ error: 'That is already your login email.' });
    }

    const [dupes] = await pool.execute(
      'SELECT id FROM users WHERE email = ? AND id <> ?',
      [newEmail, req.user.id]
    );
    if (dupes.length) {
      return res.status(409).json({ error: 'That email address is already in use.' });
    }

    const { raw, hash } = createToken();
    const expiresAt = new Date(Date.now() + EMAIL_CHANGE_TTL_MINUTES * 60 * 1000);
    await pool.execute(
      `INSERT INTO pending_email_changes (user_id, new_email, token_hash, expires_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         new_email = VALUES(new_email),
         token_hash = VALUES(token_hash),
         expires_at = VALUES(expires_at),
         created_at = CURRENT_TIMESTAMP`,
      [req.user.id, newEmail, hash, expiresAt]
    );

    await refreshLanAddress();
    const host = lanHost() || 'localhost';
    const port = process.env.PORT || 5000;
    const base = String(process.env.API_BASE_URL || '').replace(/\/+$/, '') || `http://${host}:${port}`;
    const link = `${base}/api/account/confirm-email-change?token=${encodeURIComponent(raw)}`;

    const result = await sendEmailChangeVerification({
      to: newEmail,
      link,
      expiresInMinutes: EMAIL_CHANGE_TTL_MINUTES,
    });
    if (!result.sent) {
      return res.status(503).json({ error: 'Could not send the verification email. Try again later.' });
    }

    await logSystemEvent({
      action: 'email_change_requested',
      description: `Verification requested for ${newEmail}`,
      actor: req.user.email,
    });
    log.info('email_change_requested', { id: req.user.id });
    return res.status(202).json({
      status: 'pending_verification',
      message: 'Verification link sent.',
      pendingEmail: newEmail,
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/confirm-email-change', async (req, res, next) => {
  let connection;
  try {
    const token = String(req.query.token || '');
    if (!token) {
      return res.status(400).send(page('Invalid link.', 'The verification token is missing.'));
    }

    const hash = crypto.createHash('sha256').update(token).digest('hex');
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [pendingRows] = await connection.execute(
      `SELECT p.user_id, p.new_email, u.email AS current_email
         FROM pending_email_changes p
         JOIN users u ON u.id = p.user_id
        WHERE p.token_hash = ? AND p.expires_at > NOW()
        FOR UPDATE`,
      [hash]
    );
    if (!pendingRows.length) {
      await connection.rollback();
      return res.status(400).send(page('Link expired.', 'This verification link is invalid or has expired.'));
    }

    const pending = pendingRows[0];
    const [dupes] = await connection.execute(
      'SELECT id FROM users WHERE email = ? AND id <> ?',
      [pending.new_email, pending.user_id]
    );
    if (dupes.length) {
      await connection.rollback();
      return res.status(409).send(page('Address in use.', 'That email already belongs to another account.'));
    }

    await connection.execute(
      'UPDATE users SET email = ?, email_verified = 1, updated_at = NOW() WHERE id = ?',
      [pending.new_email, pending.user_id]
    );
    // Keep the linked provider's stored email in sync so the settings page
    // does not show a stale Google email until the next Google auth (audit #45).
    await connection.execute(
      'UPDATE user_auth_providers SET provider_email = ?, updated_at = NOW() WHERE user_id = ? AND provider = ?',
      [pending.new_email, pending.user_id, 'google']
    );
    await connection.execute('DELETE FROM pending_email_changes WHERE user_id = ?', [pending.user_id]);
    await connection.commit();

    await logSystemEvent({
      action: 'email_changed',
      description: `Login email changed to ${pending.new_email}`,
      actor: pending.current_email,
    });
    log.info('email_changed', { id: pending.user_id });
    return res.send(page('Login email updated.', 'You can close this window and sign in with the new address.'));
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    return next(err);
  } finally {
    if (connection) connection.release();
  }
});

router.get('/linked-providers', requireSession, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT provider, provider_user_id, provider_email, provider_email_verified, provider_profile_picture_url, updated_at
         FROM user_auth_providers
        WHERE user_id = ?
        ORDER BY provider ASC`,
      [req.user.id]
    );
    return res.json({
      providers: rows.map((row) => ({
        provider: row.provider,
        providerUserId: row.provider_user_id,
        email: row.provider_email || null,
        emailVerified: row.provider_email_verified === 1 || row.provider_email_verified === true,
        pictureUrl: row.provider_profile_picture_url || null,
        updatedAt: row.updated_at || null,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/unlink-google', requireSession, async (req, res, next) => {
  try {
    if (!(await verifyCurrentPassword(req, res))) return undefined;

    const [links] = await pool.execute(
      `SELECT provider_user_id FROM user_auth_providers WHERE user_id = ? AND provider = 'google' LIMIT 1`,
      [req.user.id]
    );
    if (!links.length) {
      return res.status(404).json({ error: 'No Google account is linked to this account.' });
    }

    const hasPassword = Boolean(req.user.password_hash);
    if (!hasPassword) {
      return res.status(400).json({
        error: 'Set a password for this account before unlinking Google so you can still sign in. Use "Forgot password?" on the login page to set one first.',
      });
    }

    await pool.execute(`DELETE FROM user_auth_providers WHERE user_id = ? AND provider = 'google'`, [req.user.id]);
    await pool.execute(
      `UPDATE users
          SET google_id = NULL,
              google_picture_url = NULL,
              picture = CASE
                WHEN custom_picture_url IS NOT NULL AND custom_picture_url <> '' THEN custom_picture_url
                ELSE NULL
              END,
              updated_at = NOW()
        WHERE id = ?`,
      [req.user.id]
    );

    await logSystemEvent({
      action: 'google_unlinked',
      description: 'Google account unlinked from this account.',
      actor: req.user.email,
    });

    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.id]);
    return res.json({ message: 'Google account unlinked.', user: sanitizeUser(rows[0]) });
  } catch (err) {
    return next(err);
  }
});

router.post('/custom-picture/remove', requireSession, async (req, res, next) => {
  try {
    await pool.execute(
      `UPDATE users
          SET custom_picture_url = NULL,
              picture = CASE
                WHEN google_picture_url IS NOT NULL AND google_picture_url <> '' THEN google_picture_url
                ELSE NULL
              END,
              updated_at = NOW()
        WHERE id = ?`,
      [req.user.id]
    );
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [req.user.id]);
    return res.json({ message: 'Custom profile picture removed.', user: sanitizeUser(rows[0]) });
  } catch (err) {
    return next(err);
  }
});

function page(title, message) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title></head>
<body style="font-family:Arial,sans-serif;max-width:480px;margin:80px auto;padding:24px;color:#1a3a6b;">
  <h2>${title}</h2><p>${message}</p>
</body></html>`;
}

module.exports = router;
