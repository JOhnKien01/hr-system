const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const passport = require('passport');
const { rateLimit } = require('express-rate-limit');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { sendVerificationPin, sendResetEmail } = require('../utils/mailer');
const { destroyUserSessions, getActiveSessionId, setUserCurrentSession, clearUserCurrentSession } = require('../utils/sessionStore');
const { getSessionConnectionState } = require('../utils/realtime');
const { logSystemEvent } = require('../utils/auditLogger');
const { resolveAuditActor } = require('../utils/auditActor');
const { withResolvedAvatarFields, normalizePictureUrl, resolveEffectivePicture } = require('../utils/avatar');
const {
  getGoogleConfig,
  getAllowedRedirectUris,
  isAllowedRedirectUri,
  getGoogleRedirectUri,
  createOAuthState,
  isValidStateRecord,
  buildGoogleAuthUrl,
  exchangeCodeForTokens,
  verifyGoogleIdToken,
} = require('../utils/googleOAuth');

const router = express.Router();
const log = createLogger('auth');

// Per-route buckets: the credential endpoints each get their own budget so a
// burst of /verify-email lookups can't lock someone out of logging in (and
// vice versa). A fresh limiter instance per route — one shared instance would
// count every auth endpoint against a single bucket.
function makePasswordRouteLimiter(limit = 10) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
  });
}
const loginLimiter = makePasswordRouteLimiter();
// Coworkers share one public IP behind the office router, so the per-IP
// buckets are sized for a whole LAN, not one desk. Duplicate protection for
// registration comes from the per-address lock and the UNIQUE(email)
// constraint - the limiter is only a brake on runaway scripts.
const registerLimiter = makePasswordRouteLimiter(20);
const forgotLimiter = makePasswordRouteLimiter();
const resendLimiter = makePasswordRouteLimiter(15);
// Email-PIN entry is a public guessing surface too. The per-code attempt cap
// (5, enforced atomically in the route) is the primary defence; this bucket
// bounds request volume from one address without throttling a whole office LAN
// at the login-sized limit.
const emailVerifyLimiter = makePasswordRouteLimiter(30);

// Google OAuth routes: modest per-IP buckets (audit #41). The /google start
// endpoint triggers a token-exchange round-trip against Google's token endpoint
// per callback, and /google/status is publicly scrapeable; bound request volume
// per address without throttling a whole office LAN.
const googleAuthLimiter = makePasswordRouteLimiter(30);
const googleCallbackLimiter = makePasswordRouteLimiter(30);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Same rules the register page enforces client-side — re-checked here because
// the API is a public trust boundary and the frontend must never be trusted.
const PASSWORD_PATTERN = {
  length: (p) => p.length >= 8,
  uppercase: (p) => /[A-Z]/.test(p),
  lowercase: (p) => /[a-z]/.test(p),
  number: (p) => /[0-9]/.test(p),
  special: (p) => /[@#$%^&*!]/.test(p),
};

function validPassword(password) {
  return typeof password === 'string' && Object.values(PASSWORD_PATTERN).every((fn) => fn(password));
}

function invalidPasswordReason(password) {
  const labels = {
    length: 'at least 8 characters',
    uppercase: 'an uppercase letter (A-Z)',
    lowercase: 'a lowercase letter (a-z)',
    number: 'a number (0-9)',
    special: 'a special character (@#$%^&*!)',
  };
  const missing = Object.entries(PASSWORD_PATTERN)
    .filter(([, fn]) => !fn(password))
    .map(([name]) => labels[name]);
  return missing.length ? `Password needs ${missing.join(', ')}.` : null;
}

function validEmail(email) {
  return typeof email === 'string' && email.length <= 255 && EMAIL_PATTERN.test(email);
}

// Plaintext credentials and tokens are never logged; the logger additionally
// redacts any key matching its sensitive pattern.
function safeBodySummary(body) {
  const keys = Object.keys(body || {});
  return {
    fields: keys.map((k) => String(k).toLowerCase()),
    hasCredentials: keys.some((k) => /pass|token/i.test(k)),
  };
}

async function getLinkedProvidersForUser(userId) {
  if (!userId) return [];
  try {
    const [rows] = await pool.execute(
      `SELECT provider, provider_user_id, provider_email, provider_email_verified, provider_profile_picture_url
         FROM user_auth_providers
        WHERE user_id = ?
        ORDER BY provider ASC`,
      [userId]
    );
    return rows.map((row) => ({
      provider: row.provider,
      providerUserId: row.provider_user_id,
      email: row.provider_email || null,
      emailVerified: row.provider_email_verified === 1 || row.provider_email_verified === true,
      pictureUrl: normalizePictureUrl(row.provider_profile_picture_url),
    }));
  } catch {
    return [];
  }
}

function sanitizeUser(user) {
  if (!user) return null;
  const avatarUser = withResolvedAvatarFields(user);
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    firstName: user.first_name ?? null,
    middleName: user.middle_name ?? null,
    lastName: user.last_name ?? null,
    userName: user.user_name ?? null,
    phone: user.phone ?? null,
    position: user.position ?? null,
    office: user.office ?? null,
    picture: avatarUser.picture ?? null,
    customPictureUrl: avatarUser.custom_picture_url ?? null,
    googlePictureUrl: avatarUser.google_picture_url ?? null,
    role: user.role || 'user',
    emailVerified: user.email_verified === 1 || user.email_verified === true,
    hasPassword: Boolean(user.password_hash),
    linkedProviders: Array.isArray(user.linkedProviders) ? user.linkedProviders : undefined,
    permissions: user.permissions ?? null,
  };
}

// Single-use token: 32 random bytes sent in the email link, sha256 digest stored
// in the DB. Plaintext never touches the database (only the email itself).
function createToken() {
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  return { raw, hash };
}

// 6-digit confirmation PIN: cryptographically secure digits, stored only as a
// sha256 digest. The plaintext never reaches the database, a response, or a log
// line - it exists solely in the email body.
function createVerificationPin() {
  const raw = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  return { raw, hash: crypto.createHash('sha256').update(raw).digest('hex') };
}

// Wrap passport's res.logIn (session establishment) so route handlers can await it.
function establishSession(req, res, user) {
  return new Promise((resolve, reject) => {
    // Regenerate the session before logIn so a session id issued on an
    // unauthenticated page (Google OAuth start, etc.) cannot be fixed onto
    // the now-authenticated session (session-fixation hardening, audit #42).
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.logIn(user, (err2) => (err2 ? reject(err2) : resolve()));
    });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Session plumbing
//
// Passport is used ONLY for its session helpers (req.logIn / req.logout /
// req.isAuthenticated and the serialize/deserialize pair). There is no OAuth
// strategy: sign-in is email + password plus the emailed 6-digit code.
// ─────────────────────────────────────────────────────────────────────────────

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
    // A session must die the moment the account is no longer active —
    // deactivation is server-side revocation for every live session of
    // that account (the next request any of them makes gets a 401).
    if (rows.length === 0 || rows[0].status !== 'active') return done(null, false);
    done(null, rows[0]);
  } catch (err) {
    done(err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Registration: real DB-backed account + email verification (Gmail)
// ─────────────────────────────────────────────────────────────────────────────

// Serialises everything that touches ONE email address: reading the pending
// account, issuing a PIN and mailing it. Without this, two concurrent
// requests for the same address could each read "no account yet", each
// insert, and each mail a PIN - two accounts or two codes for one
// submission. The lock is a MySQL named lock, so it holds across every
// backend process, not just inside one node.
async function withAddressLock(email, fn) {
  const connection = await pool.getConnection();
  const lockName = `hris_verify_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 40)}`;
  try {
    const [rows] = await connection.execute('SELECT GET_LOCK(?, 5) AS acquired', [lockName]);
    if (!rows[0] || Number(rows[0].acquired) !== 1) {
      return { locked: false, result: null };
    }
    try {
      return { locked: true, result: await fn() };
    } finally {
      await connection.execute('SELECT RELEASE_LOCK(?)', [lockName]);
    }
  } finally {
    connection.release();
  }
}

// Creates or refreshes the PENDING account for an address and mails the PIN.
// Always runs inside withAddressLock. Returns { status, body } so the route
// can answer without having sent anything yet.
async function registerForAddress({ normalizedEmail, name, password, firstName = '', lastName = '' }) {
  // An address that already exists splits into two cases:
  //   - a PENDING registration -> the same person retrying (or a request
  //     that timed out after the account was created). Re-issue a PIN to that
  //     address AND replace the stored password hash: nobody has proven
  //     ownership of the inbox yet, so the hash left by an earlier (possibly
  //     hostile) registration must not survive verification. Without this,
  //     whoever registered first chose the password that the mailbox owner
  //     would unknowingly activate. No duplicate account is created.
  //   - anything else (active / inactive / verified) -> genuinely taken.
  const [existing] = await pool.execute(
    'SELECT id, status, email_verified, verification_resend_count, verification_last_sent_at FROM users WHERE email = ?',
    [normalizedEmail]
  );

  if (existing.length > 0) {
    const pending = existing[0];
    const isPending = pending.status === 'pending_verification'
      || (pending.email_verified !== 1 && pending.email_verified !== true);

    if (!isPending) {
      return { status: 409, body: { error: 'This email address is already registered.' } };
    }

    // Rate-limit the re-issue exactly like an explicit resend request.
    if ((pending.verification_resend_count || 0) >= 5) {
      return { status: 429, body: { error: 'Too many verification codes requested. Try again later.' } };
    }
    if (pending.verification_last_sent_at) {
      const [gap] = await pool.execute(
        'SELECT (verification_last_sent_at < DATE_SUB(NOW(), INTERVAL 60 SECOND)) AS ok FROM users WHERE id = ?',
        [pending.id]
      );
      if (!gap[0] || !gap[0].ok) {
        return { status: 429, body: { error: 'Please wait before requesting another verification code.' } };
      }
    }

    // Ownership of the address is still unproven, so the submitted password
    // replaces the stored one. The account activates with the password of the
    // most recent registration attempt, not the first one.
    const retryPasswordHash = await bcrypt.hash(password, 10);
    const retry = createVerificationPin();
    await pool.execute(
      "UPDATE users SET password_hash = ?, verification_code_hash = ?, verification_code_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE), verification_attempts = 0 WHERE id = ?",
      [retryPasswordHash, retry.hash, pending.id]
    );
    const retried = await sendVerificationPin({ to: normalizedEmail, code: retry.raw, expiresInMinutes: 10 });
    log.info('register_retry_pin', { id: pending.id, emailSent: retried.sent, credentialRefreshed: true });
    // The cooldown / counter track DELIVERED codes only: a failed send put
    // no mail in the inbox, so the user may retry immediately (the route's
    // own rate limiter still bounds the request rate).
    if (retried.sent) {
      await pool.execute(
        'UPDATE users SET verification_resend_count = verification_resend_count + 1, verification_last_sent_at = NOW() WHERE id = ?',
        [pending.id]
      );
    }

    if (!retried.sent) {
      return {
        status: 503,
        body: {
          message: retried.reason === 'auth_failed'
            ? 'Your registration is still pending and your password was updated, but the email service could not authenticate. Contact an administrator, then try again.'
            : 'Your registration is still pending and your password was updated, but the verification code could not be sent. Use the resend option on the verification screen.',
          emailSent: false,
          pending: true,
          email: normalizedEmail,
        },
      };
    }
    return {
      status: 200,
      body: {
        message: 'This registration is still pending. Your password was updated and we sent a new 6-digit verification code to your email address.',
        emailSent: true,
        pending: true,
        email: normalizedEmail,
      },
    };
  }

  const passwordHash = await bcrypt.hash(password, 10);

  // Cleanup policy for abandoned pending registrations: an account that was
  // never verified within 24 hours is dead weight - remove it so a later
  // registration for the same address starts from a clean row. Only rows in
  // the explicit pending state are touched; verified accounts are never
  // deleted here.
  await pool.execute(
    "DELETE FROM users WHERE status = 'pending_verification' AND email_verified = 0 AND created_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)"
  );

  // Preserve registration inputs as structured name fields when available.
  const regFirstName = String(firstName || '').trim();
  const regLastName = String(lastName || '').trim();

  // The account is created PENDING: status = 'pending_verification' and
  // email_verified = 0. It cannot log in and cannot reach any protected
  // route until the PIN has been validated.
  const [created] = await pool.execute(
    "INSERT INTO users (email, name, first_name, middle_name, last_name, password_hash, role, status, email_verified) VALUES (?, ?, ?, NULL, ?, ?, 'user', 'pending_verification', 0)",
    [normalizedEmail, name, regFirstName || null, regLastName || null, passwordHash]
  );

  const userId = created.insertId;

  // First-run bootstrap: a database with no active account and no admin has
  // nobody who could approve accounts, and a standalone install has no SMTP
  // configured yet, so a PIN could never be delivered. The first registration
  // therefore becomes an active administrator without the email step. The
  // conditional UPDATE is the claim: once any account is active (an existing
  // installation, or another registration that won a race), it changes
  // nothing and the normal verified flow continues.
  const [promoted] = await pool.execute(
    `UPDATE users SET role = 'admin', status = 'active', email_verified = 1
      WHERE id = ?
        AND NOT EXISTS (
          SELECT 1 FROM (SELECT id FROM users WHERE status = 'active') AS active_users
        )`,
    [userId]
  );
  if (promoted.affectedRows === 1) {
    const admin = sanitizeUser({ id: userId, email: normalizedEmail, name, role: 'admin' });
    log.info('first_admin_created', { id: userId });
    return {
      status: 201,
      body: {
        message: 'Administrator account created. Sign in with the email and password you just registered.',
        bootstrapAdmin: true,
        email: normalizedEmail,
        user: admin,
      },
    };
  }

  const pin = createVerificationPin();
  await pool.execute(
    "UPDATE users SET verification_code_hash = ?, verification_code_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE), verification_attempts = 0 WHERE id = ?",
    [pin.hash, userId]
  );

  // The raw PIN goes ONLY into the email body — never into a response or log.
  const mailed = await sendVerificationPin({ to: normalizedEmail, code: pin.raw, expiresInMinutes: 10 });
  if (mailed.sent) {
    await pool.execute(
      'UPDATE users SET verification_resend_count = verification_resend_count + 1, verification_last_sent_at = NOW() WHERE id = ?',
      [userId]
    );
  }

  const user = sanitizeUser({ id: userId, email: normalizedEmail, name, role: 'user' });
  log.info('registered', { id: user.id, emailSent: mailed.sent });

  if (mailed.sent) {
    return {
      status: 201,
      body: {
        message: 'Account created. We sent a 6-digit verification code to your email address. Enter the code to confirm your account.',
        emailSent: true,
        pending: true,
        email: normalizedEmail,
        user,
      },
    };
  }
  // The pending account is preserved so the user can resend the code from
  // the verification screen instead of registering again.
  return {
    status: 503,
    body: {
      message: mailed.reason === 'auth_failed'
        ? 'Account created, but the email service could not authenticate. Contact an administrator to fix the mail configuration, then resend the code.'
        : 'Account created, but the email service could not send the verification code right now. Use the resend option on the verification screen.',
      emailSent: false,
      pending: true,
      email: normalizedEmail,
      user,
    },
  };
}

router.post('/register', registerLimiter, async (req, res, next) => {
  log.info('register_attempt', { summary: safeBodySummary(req.body) });
  try {
    const { firstName, lastName, email, password, confirmPassword } = req.body || {};
    const name = `${String(firstName || '').trim()} ${String(lastName || '').trim()}`.trim();

    if (!name) return res.status(400).json({ error: 'Name is required.' });
    if (name.length > 255) return res.status(400).json({ error: 'Name is too long.' });

    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!validEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    if (!validPassword(password)) {
      return res.status(400).json({ error: invalidPasswordReason(password) || 'Password does not meet requirements.' });
    }

    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    // One request per address at a time: the lock is what actually prevents
    // duplicate accounts and duplicate PINs - the disabled button in the UI
    // is only a convenience.
    const outcome = await withAddressLock(normalizedEmail, () =>
      registerForAddress({
        normalizedEmail,
        name,
        password,
        firstName: String(req.body?.firstName || '').trim(),
        lastName: String(req.body?.lastName || '').trim(),
      })
    );

    if (!outcome.locked) {
      return res.status(409).json({
        error: 'A registration for this email address is already in progress. Please wait a moment and try again.',
      });
    }

    return res.status(outcome.result.status).json(outcome.result.body);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      // Lost a race against a writer outside the lock. The account exists -
      // answer with the pending path on the next attempt.
      return res.status(409).json({ error: 'This email address is already registered.' });
    }
    return next(err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Email verification — 6-digit PIN entered in the application
// ─────────────────────────────────────────────────────────────────────────────

// Validates a submitted PIN against the PENDING account for that email.
// The account is activated (email_verified = 1, status = 'active') only when
// the PIN matches, is unexpired and has not been used before.
router.post('/verify-email', emailVerifyLimiter, async (req, res, next) => {
  log.info('verify_attempt', { summary: safeBodySummary(req.body) });
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();

    if (!validEmail(email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Please enter a valid 6-digit code.' });
    }

    const [rows] = await pool.execute(
      'SELECT id, status, email_verified, verification_code_hash, verification_code_expires_at, verification_attempts FROM users WHERE email = ?',
      [email]
    );
    const user = rows[0];

    if (!user || user.email_verified === 1 || user.email_verified === true) {
      return res.status(400).json({ error: 'This code is invalid, expired, or already used.' });
    }

    if (!user.verification_code_hash || !user.verification_code_expires_at) {
      return res.status(400).json({ error: 'No verification code on file. Request a new one.' });
    }

    const [expired] = await pool.execute(
      'SELECT (verification_code_expires_at > NOW()) AS ok FROM users WHERE id = ?',
      [user.id]
    );
    if (!expired[0] || !expired[0].ok) {
      return res.status(400).json({ error: 'This code has expired. Request a new one.' });
    }

    if ((user.verification_attempts || 0) >= 5) {
      return res.status(429).json({ error: 'Too many incorrect attempts. Request a new code.' });
    }

    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    if (codeHash !== user.verification_code_hash) {
      // The cap is enforced in the UPDATE, not against the earlier snapshot:
      // parallel guesses that all read attempts = 4 can only advance the count
      // once past the limit; the losers are answered 429. A read-then-write
      // would let a burst exceed 5 attempts per code.
      const [counted] = await pool.execute(
        'UPDATE users SET verification_attempts = verification_attempts + 1 WHERE id = ? AND verification_attempts < 5',
        [user.id]
      );
      if (!counted || counted.affectedRows === 0) {
        return res.status(429).json({ error: 'Too many incorrect attempts. Request a new code.' });
      }
      return res.status(400).json({ error: 'Incorrect code. Please try again.' });
    }

    // Correct PIN: prove the address and invalidate the code in one update so
    // a replay can never succeed. The account then waits for an administrator
    // to approve it (status = 'pending_approval'); it cannot sign in until an
    // admin approves it in User Account Management.
    await pool.execute(
      "UPDATE users SET email_verified = 1, status = 'pending_approval', verification_code_hash = NULL, verification_code_expires_at = NULL, verification_attempts = 0 WHERE id = ? AND email_verified = 0",
      [user.id]
    );
    log.info('verified', { id: user.id });
    return res.json({
      message: 'Email verified. Your account is waiting for administrator approval before you can sign in.',
      pendingApproval: true,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/resend-verification', resendLimiter, async (req, res, next) => {
  log.info('resend_attempt', { summary: safeBodySummary(req.body) });
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!validEmail(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    // Same per-address lock as registration: rapid resend clicks can never
    // issue two PINs or send two emails for one account.
    const outcome = await withAddressLock(normalizedEmail, async () => {
      // Generic response either way — do not reveal whether the address has
      // an unverified account hanging around.
      const [rows] = await pool.execute(
        'SELECT id, email_verified, status, verification_resend_count, verification_last_sent_at FROM users WHERE email = ?',
        [normalizedEmail]
      );

      if (rows.length === 0 || rows[0].email_verified === 1 || rows[0].email_verified === true) {
        // Already verified / nothing to resend — still answer 200.
        return { status: 200, body: { message: 'If that address needs verification, a new code has been sent.', emailSent: true } };
      }

      const pending = rows[0];

      if ((pending.verification_resend_count || 0) >= 5) {
        return { status: 429, body: { error: 'Too many resend requests. Try again later.' } };
      }
      if (pending.verification_last_sent_at) {
        const [gap] = await pool.execute(
          'SELECT (verification_last_sent_at < DATE_SUB(NOW(), INTERVAL 60 SECOND)) AS ok FROM users WHERE id = ?',
          [pending.id]
        );
        if (!gap[0] || !gap[0].ok) {
          return { status: 429, body: { error: 'Please wait before requesting another code.' } };
        }
      }

      // A new PIN replaces the previous one (single active code per account).
      const pin = createVerificationPin();
      await pool.execute(
        "UPDATE users SET verification_code_hash = ?, verification_code_expires_at = DATE_ADD(NOW(), INTERVAL 10 MINUTE), verification_attempts = 0 WHERE id = ?",
        [pin.hash, pending.id]
      );
      const mailed = await sendVerificationPin({ to: normalizedEmail, code: pin.raw, expiresInMinutes: 10 });
      log.info('resend_result', { id: pending.id, emailSent: mailed.sent });
      // Cooldown and counter track DELIVERED codes only — a failed send left
      // nothing in the inbox, so the user may retry straight away.
      if (mailed.sent) {
        await pool.execute(
          'UPDATE users SET verification_resend_count = verification_resend_count + 1, verification_last_sent_at = NOW() WHERE id = ?',
          [pending.id]
        );
      }

      if (!mailed.sent) {
        return {
          status: 503,
          body: {
            message: mailed.reason === 'auth_failed'
              ? 'The email service could not authenticate. Contact an administrator to fix the mail configuration, then try again.'
              : 'Could not send the verification code right now. Try again in a moment.',
            emailSent: false,
          },
        };
      }
      return { status: 200, body: { message: 'A new verification code has been sent.', emailSent: true } };
    });

    if (!outcome.locked) {
      return res.status(409).json({
        error: 'A verification request for this email address is already in progress. Please wait a moment and try again.',
      });
    }

    return res.status(outcome.result.status).json(outcome.result.body);
  } catch (err) {
    return next(err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Login / logout / whoami — the real session used by the rest of the system
// ─────────────────────────────────────────────────────────────────────────────

// Guard for every route that carries employee data (the whole app except the
// credential endpoints): the httpOnly session cookie issued by /login must be
// present, otherwise the request is not signed in and gets a 401.
function requireSession(req, res, next) {
  if (!req.user || !req.isAuthenticated()) {
    return res.status(401).json({ error: 'Not signed in.' });
  }
  return next();
}

// The host part of an Origin/Host header value (port ignored) - used to spot
// a cross-origin login, where the browser will not send the session cookie.
function hostOf(value) {
  if (!value) return null;
  const raw = String(value).trim();
  try {
    // A Host header is a bare "host:port"; an Origin is a full URL.
    return new URL(raw.includes('://') ? raw : `http://${raw}`).hostname;
  } catch {
    return null;
  }
}

function frontendOriginFromRequest(req) {
  const origin = String(req.headers.origin || '').trim();
  if (origin) return origin;
  const referer = String(req.headers.referer || '').trim();
  if (referer) {
    try { return new URL(referer).origin; } catch {}
  }
  return '';
}

function defaultFrontendOrigin() {
  return String(process.env.APP_BASE_URL || '').replace(/\/+$/, '') || 'http://localhost:5173';
}

function safeFrontendRedirect(req, targetPath = '/', baseOverride = null) {
  const base = baseOverride || frontendOriginFromRequest(req) || defaultFrontendOrigin();
  const path = typeof targetPath === 'string' && targetPath.startsWith('/') ? targetPath : '/';
  return `${base}${path}`;
}

function syncEffectiveUserPicture(userRow) {
  const effective = resolveEffectivePicture(userRow);
  return effective || null;
}

async function findUserById(id) {
  const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
  return rows[0] || null;
}

async function findGoogleProviderLink(providerUserId) {
  const [rows] = await pool.execute(
    `SELECT uap.*, u.*,
            uap.provider_profile_picture_url AS linked_provider_picture_url,
            uap.provider_email AS linked_provider_email,
            uap.provider_email_verified AS linked_provider_email_verified
       FROM user_auth_providers uap
       JOIN users u ON u.id = uap.user_id
      WHERE uap.provider = 'google' AND uap.provider_user_id = ?
      LIMIT 1`,
    [providerUserId]
  );
  return rows[0] || null;
}

async function upsertGoogleLinkForUser(userId, profile, { preferGoogleNames = false } = {}) {
  const picture = normalizePictureUrl(profile.picture);
  const googleName = buildGoogleDisplayName(profile);
  const split = splitGoogleName(profile);
  const googleFirst = split.firstName || null;
  const googleMiddle = split.middleName || null;
  const googleLast = split.lastName || null;

  await pool.execute(
    `INSERT INTO user_auth_providers
       (user_id, provider, provider_user_id, provider_email, provider_email_verified, provider_profile_picture_url)
     VALUES (?, 'google', ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       provider_email = VALUES(provider_email),
       provider_email_verified = VALUES(provider_email_verified),
       provider_profile_picture_url = VALUES(provider_profile_picture_url),
       updated_at = CURRENT_TIMESTAMP`,
    [userId, profile.sub, profile.email, profile.emailVerified ? 1 : 0, picture]
  );

  const nameParams = preferGoogleNames
    ? [
        googleFirst, googleFirst, googleFirst,
        googleMiddle, googleMiddle, googleMiddle,
        googleLast, googleLast, googleLast,
        googleName, googleName, googleName,
      ]
    : [googleFirst, googleMiddle, googleLast, googleName];

  const nameSql = preferGoogleNames
    ? `
            first_name = CASE WHEN ? IS NOT NULL AND TRIM(?) <> '' THEN ? ELSE first_name END,
            middle_name = CASE WHEN ? IS NOT NULL AND TRIM(?) <> '' THEN ? ELSE middle_name END,
            last_name = CASE WHEN ? IS NOT NULL AND TRIM(?) <> '' THEN ? ELSE last_name END,
            name = CASE WHEN ? IS NOT NULL AND TRIM(?) <> '' THEN ? ELSE name END,`
    : `
            first_name = CASE
              WHEN first_name IS NULL OR TRIM(first_name) = '' THEN COALESCE(?, first_name)
              ELSE first_name
            END,
            middle_name = CASE
              WHEN middle_name IS NULL OR TRIM(middle_name) = '' THEN COALESCE(?, middle_name)
              ELSE middle_name
            END,
            last_name = CASE
              WHEN last_name IS NULL OR TRIM(last_name) = '' THEN COALESCE(?, last_name)
              ELSE last_name
            END,
            name = CASE
              WHEN name IS NULL OR TRIM(name) = '' THEN COALESCE(?, name)
              ELSE name
            END,`;

  await pool.execute(
    `UPDATE users
        SET google_id = ?,
            google_picture_url = COALESCE(?, google_picture_url),
            picture = CASE
              WHEN custom_picture_url IS NOT NULL AND custom_picture_url <> '' THEN custom_picture_url
              ELSE COALESCE(?, google_picture_url, picture)
            END,${nameSql}
            updated_at = NOW()
      WHERE id = ?`,
    [profile.sub, picture, picture, ...nameParams, userId]
  );

  // When preferring Google names, ensure composed name reflects the updated split fields.
  if (preferGoogleNames) {
    await pool.execute(
      `UPDATE users
          SET name = TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(middle_name), ''), NULLIF(TRIM(last_name), ''))),
              updated_at = NOW()
        WHERE id = ?
          AND (
            (first_name IS NOT NULL AND TRIM(first_name) <> '') OR
            (middle_name IS NOT NULL AND TRIM(middle_name) <> '') OR
            (last_name IS NOT NULL AND TRIM(last_name) <> '')
          )`,
      [userId]
    );
  } else {
    // If split names were filled but composed name is still empty/misaligned, rebuild it from available parts.
    await pool.execute(
      `UPDATE users
          SET name = TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(middle_name), ''), NULLIF(TRIM(last_name), ''))),
              updated_at = NOW()
        WHERE id = ?
          AND (name IS NULL OR TRIM(name) = '')
          AND (
            (first_name IS NOT NULL AND TRIM(first_name) <> '') OR
            (middle_name IS NOT NULL AND TRIM(middle_name) <> '') OR
            (last_name IS NOT NULL AND TRIM(last_name) <> '')
          )`,
      [userId]
    );
  }
}

function buildGoogleDisplayName(profile, fallback = '') {
  const name = String(profile?.name || '').trim();
  if (name) return name.slice(0, 255);
  const composed = `${String(profile?.givenName || '').trim()} ${String(profile?.familyName || '').trim()}`.trim();
  if (composed) return composed.slice(0, 255);
  return String(fallback || '').trim().slice(0, 255) || profile.email.split('@')[0];
}

function splitGoogleName(profile) {
  const given = String(profile?.givenName || '').trim().slice(0, 100);
  const family = String(profile?.familyName || '').trim().slice(0, 100);
  if (given || family) return { firstName: given || null, middleName: null, lastName: family || null };
  const parts = String(profile?.name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: null, middleName: null, lastName: null };
  if (parts.length === 1) return { firstName: parts[0].slice(0, 100), middleName: null, lastName: null };
  return {
    firstName: parts[0].slice(0, 100),
    middleName: parts.length > 2 ? parts.slice(1, -1).join(' ').slice(0, 100) : null,
    lastName: parts[parts.length - 1].slice(0, 100),
  };
}

// Google callback redirect key for an account that cannot sign in yet.
function statusFailKey(status) {
  return status === 'pending_approval' ? 'pending_approval' : 'account_disabled';
}

async function createUserFromGoogle(profile) {
  const name = buildGoogleDisplayName(profile);
  const { firstName, middleName, lastName } = splitGoogleName(profile);
  const googlePicture = normalizePictureUrl(profile.picture);
  // First-run bootstrap keeps its old behavior: a fresh installation with no
  // active account creates an active account (promoted to admin below). On an
  // installation that already has an active account, a new Google account
  // waits for administrator approval like a password registration.
  const [activeRows] = await pool.execute(
    "SELECT COUNT(*) AS cnt FROM users WHERE status = 'active'"
  );
  const initialStatus = Number(activeRows[0]?.cnt || 0) > 0 ? 'pending_approval' : 'active';
  const [created] = await pool.execute(
    `INSERT INTO users
       (email, name, first_name, middle_name, last_name, password_hash, role, status, email_verified, google_id, google_picture_url, picture)
     VALUES (?, ?, ?, ?, ?, NULL, 'user', ?, 1, ?, ?, ?)`,
    [profile.email, name, firstName, middleName, lastName, initialStatus, profile.sub, googlePicture, googlePicture]
  );
  const userId = created.insertId;

  // First-run bootstrap, same rule as registerForAddress: a fresh installation
  // with no other active account promotes its first Google account to admin.
  // The new account is already active, so the claim excludes its own id; once
  // any other active account exists the UPDATE changes nothing.
  const [promoted] = await pool.execute(
    `UPDATE users SET role = 'admin'
      WHERE id = ?
        AND NOT EXISTS (
          SELECT 1 FROM (SELECT id FROM users WHERE status = 'active' AND id <> ?) AS other_active
        )`,
    [userId, userId]
  );
  if (promoted.affectedRows === 1) {
    log.info('first_admin_created', { id: userId, via: 'google' });
  }

  await upsertGoogleLinkForUser(userId, profile);
  return findUserById(userId);
}

// Safety net for a fresh installation that already has an active account but
// no administrator (for example an account created by an older build before
// the first-account admin claim existed). If personnel is empty and no other
// active admin exists, the signing-in account becomes admin so it can reach
// the restore flow. Once any active admin exists it changes nothing, and it
// never runs on an installation that already holds personnel data.
async function claimAdminOnFreshInstall(user) {
  if (!user || user.role === 'admin' || user.status !== 'active') return user;
  try {
    const [admins] = await pool.execute(
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND status = 'active' AND id <> ?",
      [user.id]
    );
    if (Number(admins[0]?.cnt || 0) > 0) return user;
    const [people] = await pool.execute('SELECT COUNT(*) AS cnt FROM personnel');
    if (Number(people[0]?.cnt || 0) !== 0) return user;
    await pool.execute("UPDATE users SET role = 'admin' WHERE id = ? AND role <> 'admin'", [user.id]);
    log.info('first_admin_claimed', { id: user.id });
    return { ...user, role: 'admin' };
  } catch (err) {
    // A missing table or transient error must not block sign-in.
    log.warn('first_admin_claim_failed', { error: err.message });
    return user;
  }
}

router.post('/login', loginLimiter, async (req, res, next) => {
  log.info('login_attempt', { summary: safeBodySummary(req.body) });
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;

    // Identical generic error for unknown email AND wrong password — the
    // response must never reveal whether an account exists.
    const genericError = { error: 'Incorrect email address or password.' };

    if (!validEmail(normalizedEmail) || typeof password !== 'string') {
      return res.status(401).json(genericError);
    }

    const [rows] = await pool.execute(
      'SELECT * FROM users WHERE email = ?',
      [normalizedEmail]
    );
    let user = rows[0];

    // bcrypt-compare even when the user is missing to keep response timing flat
    // (the hash is a static throwaway string).
    const compareTarget = user?.password_hash || '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
    const matches = await bcrypt.compare(password, compareTarget);

    if (!user || !matches || !user.password_hash) {
      return res.status(401).json(genericError); // accounts without a password can't log in here either
    }

    // A pending registration (status = 'pending_verification') has not proved
    // ownership of the address yet, so it can never sign in.
    if (user.status === 'pending_verification' || (user.email_verified !== 1 && user.email_verified !== true)) {
      return res.status(403).json({
        error: 'Your email address has not been verified yet. Enter the 6-digit code we sent you, or request a new one.',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }

    if (user.status === 'pending_approval') {
      return res.status(403).json({
        error: 'Your account is waiting for administrator approval. You can sign in after an administrator approves it.',
        code: 'PENDING_APPROVAL',
      });
    }

    if (user.status !== 'active') {
      return res.status(403).json({
        error: 'This account has been deactivated. Contact an administrator.',
        code: 'ACCOUNT_DISABLED',
      });
    }

    user = await claimAdminOnFreshInstall(user);

    const activeSessionId = await getActiveSessionId(user.id);
    if (activeSessionId) {
      // A tracked session with no live app socket is abandoned: the desktop
      // app was closed or force-closed during an update, so its logout never
      // ran. Release it instead of making the user confirm a takeover.
      // 'unknown' (realtime hub not attached) keeps the old blocking rule.
      const connection = getSessionConnectionState(activeSessionId);
      const abandoned = connection === 'disconnected';

      if (!abandoned && req.body?.takeOver !== true) {
        return res.status(409).json({
          error: 'This account is already signed in on another device. Sign out there first, or sign out that device and continue here.',
          code: 'ALREADY_LOGGED_IN',
        });
      }

      await destroyUserSessions(user.id);
      await clearUserCurrentSession(user.id);
      log.warn(abandoned ? 'login_released_abandoned_session' : 'login_takeover', { id: user.id });
    }

    await pool.execute('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
    // Remove any legacy/pre-migration session rows for this user so only the
    // new session remains (none of them is the one we're about to create).
    await destroyUserSessions(user.id);
    await establishSession(req, res, user);
    await setUserCurrentSession(user.id, req.sessionID);

    // Remember me decides the cookie LIFETIME only (never what the session
    // can access): unchecked -> browser-session cookie (no Expires, gone
    // when the browser closes); checked -> the default persistent 7-day
    // cookie. The change is safe after logIn because the Set-Cookie header
    // is built from the session's cookie state when the response is sent,
    // and express-session ignores cookie-only changes when re-saving.
    if (req.body?.rememberMe !== true) {
      req.session.cookie.maxAge = null;
    }

    // The History page's login entries are written here, not by the browser:
    // the server is the only party that knows a session was actually created.
    // Attribution is the account that just signed in.
    await logSystemEvent({
      action: 'user logged in',
      description: 'Signed in from this device.',
      actor: resolveAuditActor(user),
    });

    log.info('login_ok', { id: user.id, rememberMe: req.body?.rememberMe === true });

    // The session cookie is host-scoped and SameSite=Lax, so a page served
    // from a DIFFERENT host than the API (the app on one machine, the API on
    // another) makes the browser drop the cookie on every follow-up call -
    // the login succeeds and then every session request answers 401. The
    // port may differ (same host is still same-site); the host may not.
    const pageHost = hostOf(req.headers.origin);
    const apiHost = hostOf(req.headers['x-forwarded-host'] || req.headers.host);
    if (pageHost && apiHost && pageHost !== apiHost) {
      log.warn('login_cross_origin', {
        pageHost,
        apiHost,
        hint: 'the session cookie is SameSite=Lax - serve the app and the API from one origin (VITE_API_URL=/api + the Vite proxy)',
      });
    }
    const { loadEffectivePermissions } = require('../middleware/permissions');
    const loginPermissions = await loadEffectivePermissions(user);
    return res.json({ message: 'Login successful.', user: sanitizeUser({ ...user, permissions: loginPermissions }) });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', async (req, res) => {
  const wasLoggedIn = Boolean(req.user);
  const userId = req.user?.id;
  const sessionId = req.sessionID;
  // Revoke every session for this account (not just the current one) so that
  // signing out on one device clears the single-session block everywhere.
  if (userId) {
    try { await destroyUserSessions(userId); } catch {}
    try { await clearUserCurrentSession(userId); } catch {}
  }
  req.logout(() => {
    req.session.destroy(() => {
      res.clearCookie('connect.sid');
      log.info('logout', { wasLoggedIn, id: userId ?? null });
      return res.json({ message: 'Signed out.' });
    });
  });
});

router.get('/me', async (req, res) => {
  if (!req.user || !req.isAuthenticated()) {
    return res.status(401).json({ error: 'Not signed in.' });
  }
  const currentUser = await claimAdminOnFreshInstall(req.user);
  const linkedProviders = await getLinkedProvidersForUser(currentUser.id);
  const { loadEffectivePermissions } = require('../middleware/permissions');
  const permissions = await loadEffectivePermissions(currentUser);
  return res.json(sanitizeUser({ ...currentUser, linkedProviders, permissions }));
});

// ─────────────────────────────────────────────────────────────────────────────
// Forgot / reset password — token-based single-use links via the mailer
// ─────────────────────────────────────────────────────────────────────────────

router.post('/forgot-password', forgotLimiter, async (req, res, next) => {
  log.info('forgot_attempt', { summary: safeBodySummary(req.body) });
  try {
    const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
    const genericMessage = 'If that email address belongs to an account, password reset instructions are on their way.';

    if (!validEmail(normalizedEmail)) {
      return res.json({ message: genericMessage, emailSent: true });
    }

    // The account is looked up by the address itself, and the mail goes to
    // the address STORED on that account - there is no "send the reset link
    // somewhere else" parameter anywhere in this flow, so a reset mail can
    // never be redirected to another person.
    const [rows] = await pool.execute(
      'SELECT id, email FROM users WHERE email = ? AND email_verified = 1',
      [normalizedEmail]
    );
    if (rows.length === 0) {
      // Unknown (or still unverified) account: the same generic answer, so
      // the response never reveals whether the address is registered.
      return res.json({ message: genericMessage, emailSent: true });
    }

    // The frontend may suggest the origin it is running on, so a colleague
    // on another machine gets a link that opens on THEIR device. The
    // suggestion is only honoured when it is on the deployment's allow-list
    // (APP_BASE_URL / APP_ALLOWED_ORIGINS) - see utils/appUrl.js. The mail
    // itself always goes to the address stored on the account.
    const appOrigin = String(req.body?.appOrigin || '').trim();
    const { raw, hash } = createToken();
    await pool.execute(
      'UPDATE users SET reset_token_hash = ?, reset_expires_at = DATE_ADD(NOW(), INTERVAL 1 HOUR) WHERE id = ?',
      [hash, rows[0].id]
    );
    const mailed = await sendResetEmail({ to: rows[0].email, token: raw, appOrigin });
    log.info('forgot_result', { id: rows[0].id, emailSent: mailed.sent, appOrigin: appOrigin || null });
    if (!mailed.sent) {
      // Same generic body — but logged so a retry is possible, never a silent
      // loss. emailSent:false tells the caller the mail service refused it.
      return res.json({ message: genericMessage, emailSent: false });
    }
    return res.json({ message: genericMessage, emailSent: true });
  } catch (err) {
    return next(err);
  }
});

router.post('/reset-password', async (req, res, next) => {
  log.info('reset_attempt', { summary: safeBodySummary(req.body) });
  try {
    const { token, password, confirmPassword } = req.body || {};

    if (!validPassword(password)) {
      return res.status(400).json({ error: invalidPasswordReason(password) || 'Password does not meet requirements.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    if (typeof token !== 'string' || token.length !== 64) {
      return res.status(400).json({ error: 'This reset link is invalid, expired, or already used. Request a new reset email.' });
    }
    const hash = crypto.createHash('sha256').update(token).digest('hex');

    const [rows] = await pool.execute(
      'SELECT id FROM users WHERE reset_token_hash = ? AND reset_expires_at > NOW()',
      [hash]
    );
    if (rows.length === 0) {
      return res.status(400).json({ error: 'This reset link is invalid, expired, or already used. Request a new reset email.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    // Clearing the token in the same update makes it single-use even if two
    // requests race the same link.
    await pool.execute(
      'UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?',
      [passwordHash, rows[0].id]
    );
    // The reset proves mailbox ownership, not control of any existing session:
    // every session of the account is revoked, including one in this browser.
    const revoked = await destroyUserSessions(rows[0].id);
    await clearUserCurrentSession(rows[0].id);
    log.info('password_reset', { id: rows[0].id, sessionsRevoked: revoked });
    return res.json({ message: 'Password updated. You can sign in with the new password now.' });
  } catch (err) {
    return next(err);
  }
});

// Re-checks the signed-in account's password before a sensitive action.
// Account Settings and the Trash Bin cleanup share this one bcrypt rule, so a
// password accepted in one place is accepted (or rejected) identically in the
// other. Returns { ok: true } or { ok: false, status, error }.
async function verifyAccountPassword(user, password) {
  const value = String(password || '');
  if (!value) {
    return { ok: false, status: 400, error: 'Current password is required.' };
  }
  if (!user?.password_hash) {
    return { ok: false, status: 400, error: 'This account has no password set.' };
  }
  const matches = await bcrypt.compare(value, user.password_hash);
  if (!matches) {
    return { ok: false, status: 401, error: 'Current password is incorrect.' };
  }
  return { ok: true };
}

router.get('/google/status', (_req, res) => {
  const { configured } = getGoogleConfig();
  const redirectUris = configured ? getAllowedRedirectUris() : [];
  res.json({ enabled: configured && redirectUris.length > 0 });
});

router.get('/google', googleAuthLimiter, async (req, res) => {
  const { configured } = getGoogleConfig();
  const redirectUri = String(req.query.redirect_uri || '').trim();
  const mode = String(req.query.mode || 'login').trim().toLowerCase();
  const returnTo = String(req.query.return_to || '').trim();
  // Only the sign-in page's ALREADY_LOGGED_IN recovery sets this. It rides in
  // the OAuth state record, so the callback can never be told to take over by
  // the URL alone.
  const takeOver = String(req.query.take_over || '') === '1';
  // Optional hint from the desktop account picker. Google still runs its
  // normal sign-in; this only preselects the email field/account.
  const rawLoginHint = String(req.query.login_hint || '').trim().toLowerCase();
  const loginHint = validEmail(rawLoginHint) ? rawLoginHint : '';

  if (!configured) {
    return res.status(503).json({ error: 'Google sign-in is not configured.' });
  }
  if (!isAllowedRedirectUri(redirectUri)) {
    return res.status(400).json({ error: 'Invalid Google redirect URI configuration.' });
  }
  const googleRedirectUri = getGoogleRedirectUri(redirectUri);
  if (mode !== 'login' && mode !== 'link') {
    return res.status(400).json({ error: 'Invalid Google sign-in mode.' });
  }
  if (mode === 'link') {
    if (!req.user || !req.isAuthenticated()) {
      return res.redirect(safeFrontendRedirect(req, '/settings/profile-settings?google=signin_required'));
    }
  }

  const stateRecord = createOAuthState({
    mode,
    redirectUri: googleRedirectUri,
    userId: mode === 'link' ? req.user.id : null,
    returnTo: returnTo.startsWith('/') ? returnTo : '',
    takeOver: mode === 'login' && takeOver,
  });
  if (!req.session.googleOAuth || typeof req.session.googleOAuth !== 'object') {
    req.session.googleOAuth = {};
  }
  req.session.googleOAuth[stateRecord.state] = stateRecord;
  // Keep the map bounded: prune expired entries, then cap to the newest 5.
  const now = Date.now();
  for (const key of Object.keys(req.session.googleOAuth)) {
    const rec = req.session.googleOAuth[key];
    if (!rec || Number(rec.expiresAt) <= now) delete req.session.googleOAuth[key];
  }
  const remaining = Object.keys(req.session.googleOAuth);
  if (remaining.length > 5) {
    remaining.slice(0, remaining.length - 5).forEach((key) => delete req.session.googleOAuth[key]);
  }

  try {
    const url = buildGoogleAuthUrl({
      redirectUri: googleRedirectUri,
      state: stateRecord.state,
      nonce: stateRecord.nonce,
      prompt: mode === 'link' ? 'consent select_account' : 'select_account',
      loginHint,
    });
    return res.redirect(url);
  } catch (err) {
    if (req.session?.googleOAuth) delete req.session.googleOAuth[stateRecord.state];
    log.error('google_start_failed', { error: err.message });
    return res.redirect(safeFrontendRedirect(req, mode === 'link' ? '/settings/profile-settings?google=start_failed' : '/?google=start_failed'));
  }
});

router.get('/google/callback', googleCallbackLimiter, async (req, res) => {
  const { configured } = getGoogleConfig();
  const state = String(req.query.state || '');
  const code = String(req.query.code || '');
  const oauthError = String(req.query.error || '');
  const saved = req.session?.googleOAuth?.[state] || null;
  const mode = saved?.mode === 'link' ? 'link' : 'login';
  const failPath = mode === 'link' ? '/settings/profile-settings' : '/';
  // Post-auth redirects return to the allow-listed redirect URI's own origin, so
  // a Referer/Origin-derived base can never bounce the user to a foreign host.
  let redirectBase = '';
  if (saved?.redirectUri) {
    try { redirectBase = new URL(saved.redirectUri).origin; } catch { redirectBase = ''; }
  }

  const redirectFail = (key, extra = '') => {
    if (req.session?.googleOAuth && state) delete req.session.googleOAuth[state];
    const params = new URLSearchParams({ google: key });
    if (extra) params.set('detail', extra);
    return res.redirect(safeFrontendRedirect(req, `${failPath}?${params.toString()}`, redirectBase));
  };

  if (!configured) return redirectFail('not_configured');
  if (oauthError) {
    if (oauthError === 'access_denied') return redirectFail('cancelled');
    return redirectFail('failed');
  }
  if (!isValidStateRecord(saved, state)) return redirectFail('invalid_state');
  if (!code) return redirectFail('missing_code');
  if (!isAllowedRedirectUri(saved.redirectUri)) return redirectFail('invalid_redirect');

  if (req.session?.googleOAuth && state) delete req.session.googleOAuth[state];

  try {
    const tokens = await exchangeCodeForTokens({ code, redirectUri: saved.redirectUri });
    if (!tokens.id_token) return redirectFail('invalid_token');
    const profile = await verifyGoogleIdToken(tokens.id_token, saved.nonce);
    if (!profile.emailVerified) return redirectFail('email_unverified');

    if (mode === 'link') {
      if (!req.user || !req.isAuthenticated() || !saved.userId || req.user.id !== saved.userId) {
        return redirectFail('signin_required');
      }
      const linkedElsewhere = await findGoogleProviderLink(profile.sub);
      if (linkedElsewhere && Number(linkedElsewhere.user_id) !== Number(req.user.id)) {
        return redirectFail('already_linked');
      }
      await upsertGoogleLinkForUser(req.user.id, profile, { preferGoogleNames: true });
      const refreshed = await findUserById(req.user.id);
      if (refreshed) req.user = refreshed;
      log.info('google_linked', { id: req.user.id, sub: profile.sub });
      const linkedParams = new URLSearchParams({ google: 'linked', google_email: profile.email });
      return res.redirect(safeFrontendRedirect(req, `/settings/profile-settings?${linkedParams.toString()}`, redirectBase));
    }

    // Login mode
    const linked = await findGoogleProviderLink(profile.sub);
    let user = null;
    if (linked) {
      if (linked.status !== 'active') {
        return redirectFail(statusFailKey(linked.status));
      }
      user = await findUserById(linked.user_id);
      if (user) {
        await upsertGoogleLinkForUser(user.id, profile, { preferGoogleNames: false });
        // Update google picture on subsequent auth without overwriting custom picture.
        user = await findUserById(user.id);
      }
    } else {
      const [existingByEmail] = await pool.execute('SELECT * FROM users WHERE email = ? LIMIT 1', [profile.email]);
      if (existingByEmail.length > 0) {
        user = existingByEmail[0];
        if (user.status !== 'active') return redirectFail(statusFailKey(user.status));
        const [existingGoogle] = await pool.execute(
          "SELECT provider_user_id FROM user_auth_providers WHERE user_id = ? AND provider = 'google' LIMIT 1",
          [user.id]
        );
        if (existingGoogle.length > 0 && existingGoogle[0].provider_user_id !== profile.sub) {
          return redirectFail('google_account_conflict');
        }
        await upsertGoogleLinkForUser(user.id, profile, { preferGoogleNames: false });
        user = await findUserById(user.id);
        await logSystemEvent({
          action: 'google_account_linked',
          description: `Linked Google account on sign-in (${profile.email}).`,
          actor: resolveAuditActor(user),
        });
        log.info('google_linked_by_email', { id: user.id, sub: profile.sub });
      } else {
      let created = false;
      try {
        user = await createUserFromGoogle(profile);
        created = true;
      } catch (err) {
        // Two simultaneous first sign-ins can both pass the existence check
        // above; the loser hits ER_DUP_ENTRY on users.email. Re-read the
        // provider link the winner created and continue the normal login path
        // instead of surfacing a generic failure (audit #44).
        if (err && err.code === 'ER_DUP_ENTRY') {
          const raced = await findGoogleProviderLink(profile.sub);
          if (raced) {
            user = await findUserById(raced.user_id);
            if (user) await upsertGoogleLinkForUser(user.id, profile, { preferGoogleNames: false });
            user = user ? await findUserById(user.id) : null;
          } else {
            const [racedByEmail] = await pool.execute('SELECT * FROM users WHERE email = ? LIMIT 1', [profile.email]);
            if (racedByEmail.length > 0) {
              user = racedByEmail[0];
              if (user.status !== 'active') return redirectFail(statusFailKey(user.status));
              const [existingGoogle] = await pool.execute(
                "SELECT provider_user_id FROM user_auth_providers WHERE user_id = ? AND provider = 'google' LIMIT 1",
                [user.id]
              );
              if (existingGoogle.length > 0 && existingGoogle[0].provider_user_id !== profile.sub) {
                return redirectFail('google_account_conflict');
              }
              await upsertGoogleLinkForUser(user.id, profile, { preferGoogleNames: false });
              user = await findUserById(user.id);
            } else {
              return redirectFail('account_exists');
            }
          }
        } else {
          throw err;
        }
      }
      if (created && user) {
        await logSystemEvent({
          action: 'google_account_created',
          description: `Account created via Google sign-in (${profile.email}).`,
          actor: profile.email,
        });
      }
      }
    }

    if (!user || user.status !== 'active') return redirectFail(statusFailKey(user?.status));
    user = await claimAdminOnFreshInstall(user);

    const activeSessionId = await getActiveSessionId(user.id);
    if (activeSessionId) {
      // Same stale-session recovery as the password form: Google has just
      // verified the account holder (email + verified address), and the flag
      // only exists in a state record this server created. An abandoned
      // session (closed/updated device, no live socket) needs no flag.
      const connection = getSessionConnectionState(activeSessionId);
      const abandoned = connection === 'disconnected';
      if (!abandoned && !saved?.takeOver) return redirectFail('already_logged_in');
      await destroyUserSessions(user.id);
      await clearUserCurrentSession(user.id);
      log.warn(abandoned ? 'google_login_released_abandoned_session' : 'google_login_takeover', { id: user.id });
    }

    await pool.execute('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
    await establishSession(req, res, user);
    await setUserCurrentSession(user.id, req.sessionID);
    await destroyUserSessions(user.id, { exceptSessionId: req.sessionID });
    await logSystemEvent({
      action: 'user logged in',
      description: 'Signed in with Google from this device.',
      actor: resolveAuditActor(user),
    });
    log.info('google_login_ok', { id: user.id, sub: profile.sub });
    // google_email lets the desktop sign-in window label the saved Google
    // account that owns this session's cookie store. The desktop window
    // removes the parameter before the app page loads.
    const loginParams = new URLSearchParams({ google_email: profile.email });
    return res.redirect(safeFrontendRedirect(req, `/dashboard?${loginParams.toString()}`, redirectBase));
  } catch (err) {
    log.error('google_callback_failed', { error: err.message });
    return redirectFail('failed');
  }
});

module.exports = router;
// Shared trust-boundary validators/token helper, reused by /api/account routes.
module.exports.validEmail = validEmail;
module.exports.validPassword = validPassword;
module.exports.invalidPasswordReason = invalidPasswordReason;
module.exports.createToken = createToken;
module.exports.createVerificationPin = createVerificationPin;
module.exports.sanitizeUser = sanitizeUser;
// Session guard, reused by the /api routes that serve employee data.
module.exports.requireSession = requireSession;
// Password re-check, reused by Account Settings.
module.exports.verifyAccountPassword = verifyAccountPassword;
// Pending-registration refresh, exercised by the password-replacement test.
module.exports.registerForAddress = registerForAddress;

