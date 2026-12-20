// routes/accountRoutes.js
//
// Account Settings endpoints that the frontend already calls
// (frontend/src/api/accountApi.js and loginEmailApi.js):
//
//   POST /api/account/update-profile         profile fields + currentPassword
//   POST /api/account/request-password-otp    currentPassword -> email OTP sent
//   POST /api/account/verify-password-otp     otp -> single-use authToken (consumes code)
//   POST /api/account/change-password         currentPassword + authToken + newPassword
//   POST /api/account/request-email-change    newEmail  -> 202, verification sent
//   GET  /api/account/confirm-email-change    ?token=... -> applies the change
//
// The login email is an authentication identity, so it never travels through
// update-profile — see docs/login-email-change-contract.md. A password change
// is a second-factor flow: the OTP is mailed to the account's own verified
// address and is checked server-side in the same request that stores the new
// hash. Verify consumes the code and returns a short-lived single-use token
// bound to the session; the final change-password requires that token plus the
// current password. The Security Passcode is not involved in this workflow.

const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { logSystemEvent } = require('../utils/auditLogger');
const { lanHost, refreshLanAddress } = require('../utils/appUrl');
const { sendEmailChangeVerification, sendPasswordChangeOtp } = require('../utils/mailer');
const { destroyUserSessions, setUserCurrentSession } = require('../utils/sessionStore');
const { resolveEffectivePicture } = require('../utils/avatar');
const { resolveAuditActor } = require('../utils/auditActor');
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
const PASSWORD_OTP_TTL_MINUTES = 5;
const PASSWORD_AUTH_TTL_MINUTES = 5;
const PASSWORD_OTP_RESEND_SECONDS = 60;
const PASSWORD_OTP_MAX_ATTEMPTS = 5;
const PASSWORD_OTP_LOCK_MINUTES = 15;
const PASSWORD_OTP_MAX_PER_HOUR = 5;

// A 6-digit code is trivially brute-forced from a plain SHA-256 digest, so both
// verifiers are keyed HMACs using the same mandatory secret that signs sessions.
// The auth token is also bound to the issuing session so a leaked token cannot
// be replayed from another browser.
const OTP_HASH_KEY = process.env.SESSION_SECRET;
if (!OTP_HASH_KEY) {
  throw new Error('SESSION_SECRET is required for password-change OTP hashing.');
}
function otpDigest(code) {
  return crypto.createHmac('sha256', OTP_HASH_KEY).update(`pwotp:${code}`).digest('hex');
}
function authDigest(token, sessionId) {
  return crypto.createHmac('sha256', OTP_HASH_KEY)
    .update(`pwauth:${token}:${sessionId || ''}`)
    .digest('hex');
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

// Per-user buckets: coworkers share one office IP, so a per-IP limiter would
// either throttle the whole LAN or be useless. requireSession runs first, so
// req.user.id is always available to key the bucket. The in-memory bucket is a
// brake; the 5/hour generation budget and 60s cooldown live on the user row so
// they survive restarts and multiple sessions.
function makeUserLimiter(limit, message, windowMs = 15 * 60 * 1000) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `user:${req.user?.id || 'unknown'}`,
    message: { error: message },
  });
}
const passwordOtpRequestLimiter = makeUserLimiter(
  PASSWORD_OTP_MAX_PER_HOUR,
  'Too many verification codes requested. Try again later.',
  60 * 60 * 1000
);
const verifyPasswordOtpLimiter = makeUserLimiter(
  10,
  'Too many verification attempts. Try again later.'
);
const changePasswordLimiter = makeUserLimiter(
  10,
  'Too many password change attempts. Try again later.'
);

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

// The OTP always goes to the address on the authenticated user's own row —
// never to an address supplied by the request body.
async function passwordOtpUser(userId) {
  const [rows] = await pool.execute(
    `SELECT email, email_verified FROM users WHERE id = ?`,
    [userId]
  );
  return rows[0];
}

// Shared by the verify step and the final change. The caller owns the
// transaction. A *wrong* code commits only the attempt counter (and sets the
// lock at the cap); a correct code is not consumed here — /verify consumes it
// and issues a single-use token that /change-password then consumes.
async function checkPasswordOtp(connection, userId, otp) {
  const [rows] = await connection.execute(
    `SELECT password_change_otp_hash, password_change_otp_attempts,
            password_change_otp_locked_until > NOW() AS otp_locked,
            (password_change_otp_expires_at > NOW()) AS otp_fresh
       FROM users WHERE id = ? FOR UPDATE`,
    [userId]
  );
  const otpRow = rows[0];
  if (otpRow?.otp_locked) {
    return { ok: false, status: 429, error: 'Too many incorrect codes. Try again later.' };
  }
  if (!otpRow?.password_change_otp_hash) {
    return { ok: false, status: 400, error: 'Request a verification code first.' };
  }
  if (otpRow.password_change_otp_attempts >= PASSWORD_OTP_MAX_ATTEMPTS) {
    return { ok: false, status: 429, error: 'Too many incorrect codes. Request a new one.' };
  }
  if (!otpRow.otp_fresh) {
    return { ok: false, status: 400, error: 'Verification code expired. Request a new one.' };
  }
  if (!safeEqual(otpDigest(otp), otpRow.password_change_otp_hash)) {
    const attempts = otpRow.password_change_otp_attempts + 1;
    const lockSql = attempts >= PASSWORD_OTP_MAX_ATTEMPTS
      ? `, password_change_otp_locked_until = DATE_ADD(NOW(), INTERVAL ${PASSWORD_OTP_LOCK_MINUTES} MINUTE)`
      : '';
    await connection.execute(
      `UPDATE users SET password_change_otp_attempts = ?${lockSql} WHERE id = ?`,
      [attempts, userId]
    );
    return {
      ok: false,
      status: attempts >= PASSWORD_OTP_MAX_ATTEMPTS ? 429 : 400,
      error: attempts >= PASSWORD_OTP_MAX_ATTEMPTS
        ? 'Too many incorrect codes. Try again later.'
        : 'Incorrect verification code.',
      increment: true,
    };
  }
  return { ok: true };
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
    await logSystemEvent({
      action: 'account profile updated',
      description: 'Updated account profile details.',
      actor: resolveAuditActor(req.user),
    });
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
    await logSystemEvent({
      action: 'account preferences updated',
      description: 'Updated account preferences.',
      actor: resolveAuditActor(req.user),
    });
    return res.json({ message: 'Preferences saved.', preferences: prefs });
  } catch (err) {
    return next(err);
  }
});

// Step 1 of the password change: re-prove the account password, then email a
// short-lived code to the address on the user's own row. It never accepts an
// email from the client, so an attacker cannot redirect the second factor.
router.post('/request-password-otp', requireSession, passwordOtpRequestLimiter, async (req, res, next) => {
  try {
    // Accounts without a password (e.g. Google-only) have nothing to prove;
    // setting the first password skips the current-password check.
    if (req.user.password_hash) {
      if (!(await verifyCurrentPassword(req, res))) return undefined;
    }

    const user = await passwordOtpUser(req.user.id);
    if (!user?.email || user.email_verified !== 1) {
      return res.status(403).json({
        error: 'A verified email address is required to change your password.',
      });
    }

    const raw = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const hash = otpDigest(raw);
    // Cooldown, 5/hour budget and invalidation of any previous challenge are
    // all part of one conditional UPDATE, so parallel requests or extra browser
    // sessions cannot each issue a live code. The counter is DB-backed, not an
    // in-memory bucket that a server restart or a new session would reset.
    const windowReset = `(password_change_otp_request_window_start IS NULL
        OR password_change_otp_request_window_start < DATE_SUB(NOW(), INTERVAL 1 HOUR))`;
    const [issued] = await pool.execute(
      `UPDATE users
          SET password_change_otp_hash = ?,
              password_change_otp_expires_at = DATE_ADD(NOW(), INTERVAL ${PASSWORD_OTP_TTL_MINUTES} MINUTE),
              password_change_otp_attempts = 0,
              password_change_otp_locked_until = NULL,
              password_change_otp_last_sent_at = NOW(),
              password_change_auth_hash = NULL,
              password_change_auth_expires_at = NULL,
              password_change_otp_request_count = IF(${windowReset}, 1, password_change_otp_request_count + 1),
              password_change_otp_request_window_start = IF(${windowReset}, NOW(), password_change_otp_request_window_start)
        WHERE id = ?
          AND (password_change_otp_last_sent_at IS NULL
               OR password_change_otp_last_sent_at < DATE_SUB(NOW(), INTERVAL ${PASSWORD_OTP_RESEND_SECONDS} SECOND))
          AND (${windowReset} OR password_change_otp_request_count < ${PASSWORD_OTP_MAX_PER_HOUR})`,
      [hash, req.user.id]
    );
    if (!issued.affectedRows) {
      const [state] = await pool.execute(
        `SELECT (password_change_otp_last_sent_at > DATE_SUB(NOW(), INTERVAL ${PASSWORD_OTP_RESEND_SECONDS} SECOND)) AS cooling,
                (NOT ${windowReset} AND password_change_otp_request_count >= ${PASSWORD_OTP_MAX_PER_HOUR}) AS budget_exhausted
           FROM users WHERE id = ?`,
        [req.user.id]
      );
      return res.status(429).json({
        error: state[0]?.budget_exhausted
          ? 'Too many verification codes requested. Try again later.'
          : 'A verification code was just sent. Please wait before requesting another.',
      });
    }

    const mailed = await sendPasswordChangeOtp({
      to: user.email,
      code: raw,
      expiresInMinutes: PASSWORD_OTP_TTL_MINUTES,
    });
    if (!mailed.sent) {
      // Do not leave a usable code behind when delivery failed.
      await pool.execute(
        `UPDATE users SET password_change_otp_hash = NULL, password_change_otp_expires_at = NULL,
             password_change_auth_hash = NULL, password_change_auth_expires_at = NULL,
             password_change_otp_last_sent_at = NULL
          WHERE id = ?`,
        [req.user.id]
      );
      return res.status(503).json({ error: 'Could not send the verification email. Try again later.' });
    }

    log.info('password_change_otp_sent', { id: req.user.id });
    return res.json({
      message: 'Verification code sent to your registered email.',
      expiresInMinutes: PASSWORD_OTP_TTL_MINUTES,
    });
  } catch (err) {
    return next(err);
  }
});

// Step 2: prove the emailed code works, then consume it in the same transaction
// and issue a short-lived, single-use authorization token bound to this user and
// session. The new-password form must present that token; the code itself cannot
// be replayed and the token cannot be used from another browser.
router.post('/verify-password-otp', requireSession, verifyPasswordOtpLimiter, async (req, res, next) => {
  let connection;
  try {
    const otp = String(req.body?.otp || '').trim();
    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Enter the 6-digit code sent to your email.' });
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const check = await checkPasswordOtp(connection, req.user.id, otp);
    if (!check.ok) {
      if (check.increment) await connection.commit(); else await connection.rollback();
      return res.status(check.status).json({ error: check.error });
    }
    const authToken = crypto.randomBytes(32).toString('hex');
    await connection.execute(
      `UPDATE users
          SET password_change_otp_hash = NULL, password_change_otp_expires_at = NULL,
              password_change_otp_attempts = 0, password_change_otp_locked_until = NULL,
              password_change_otp_last_sent_at = NULL,
              password_change_auth_hash = ?,
              password_change_auth_expires_at = DATE_ADD(NOW(), INTERVAL ${PASSWORD_AUTH_TTL_MINUTES} MINUTE)
        WHERE id = ?`,
      [authDigest(authToken, req.sessionID), req.user.id]
    );
    await connection.commit();
    return res.json({
      message: 'Verification code confirmed.',
      authToken,
      expiresInMinutes: PASSWORD_AUTH_TTL_MINUTES,
    });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    return next(err);
  } finally {
    if (connection) connection.release();
  }
});

router.post('/change-password', requireSession, changePasswordLimiter, async (req, res, next) => {
  let connection;
  try {
    const newPassword = String(req.body?.newPassword || '');
    const reason = invalidPasswordReason(newPassword);
    if (reason) return res.status(400).json({ error: reason });
    if (req.user.password_hash) {
      if (!(await verifyCurrentPassword(req, res))) return undefined;
      if (String(req.body.currentPassword) === newPassword) {
        return res.status(400).json({ error: 'New password must be different.' });
      }
    }

    // The emailed code was consumed by /verify-password-otp. This endpoint
    // accepts only the short-lived token that call issued, bound to this user
    // and session; a client "verified" flag or a raw OTP is never enough.
    const authToken = String(req.body?.authToken || '');
    if (!/^[a-f0-9]{64}$/.test(authToken)) {
      return res.status(400).json({ error: 'Verify the code sent to your email first.' });
    }
    const newHash = await bcrypt.hash(newPassword, 10);

    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [authRows] = await connection.execute(
      `SELECT password_change_auth_hash,
              (password_change_auth_expires_at > NOW()) AS auth_fresh
         FROM users WHERE id = ? FOR UPDATE`,
      [req.user.id]
    );
    const auth = authRows[0];
    if (!auth?.password_change_auth_hash || !auth.auth_fresh
      || !safeEqual(authDigest(authToken, req.sessionID), auth.password_change_auth_hash)) {
      await connection.rollback();
      return res.status(400).json({ error: 'Verification expired. Request a new code.' });
    }

    // Row lock is still held: consume the token in the same transaction so a
    // parallel replay cannot reuse it while this one is writing the hash.
    await connection.execute(
      `UPDATE users
          SET password_hash = ?, password_change_auth_hash = NULL,
              password_change_auth_expires_at = NULL, updated_at = NOW()
        WHERE id = ?`,
      [newHash, req.user.id]
    );
    await connection.commit();

    // A new password invalidates every session established with the old one.
    // The caller's own browser stays signed in; every other device must sign
    // in again (otherwise a stolen session survives the password change).
    const revoked = await destroyUserSessions(req.user.id, { exceptSessionId: req.sessionID });
    await setUserCurrentSession(req.user.id, req.sessionID);

    log.info('password_changed', { id: req.user.id, otpVerified: true, sessionsRevoked: revoked });
    await logSystemEvent({
      action: 'account password changed',
      description: 'Changed the account password and revoked other sessions.',
      actor: resolveAuditActor(req.user),
    });
    return res.json({ message: 'Password updated. Other devices have been signed out.' });
  } catch (err) {
    if (connection) await connection.rollback().catch(() => {});
    return next(err);
  } finally {
    if (connection) connection.release();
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
