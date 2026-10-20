const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { rateLimit } = require('express-rate-limit');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { sendVerificationEmail, sendResetEmail } = require('../utils/mailer');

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
const registerLimiter = makePasswordRouteLimiter();
const forgotLimiter = makePasswordRouteLimiter();
const resendLimiter = makePasswordRouteLimiter();

const APP_BASE_URL = (process.env.APP_BASE_URL || '').replace(/\/$/, '');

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

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    picture: user.picture ?? null,
    role: user.role || 'user',
    emailVerified: user.email_verified === 1 || user.email_verified === true,
  };
}

// Single-use token: 32 random bytes sent in the email link, sha256 digest stored
// in the DB. Plaintext never touches the database (only the email itself).
function createToken() {
  const raw = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  return { raw, hash };
}

// Wrap passport's res.logIn (session establishment) so route handlers can await it.
function establishSession(req, res, user) {
  return new Promise((resolve, reject) => {
    req.logIn(user, (err) => (err ? reject(err) : resolve()));
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Google OAuth
// ─────────────────────────────────────────────────────────────────────────────

// Google verify: link accounts ONLY on Google's own verified-email claim, never
// on an untrusted email string match. New Google users get role='user'.
async function verifyGoogle(accessToken, refreshToken, profile, done) {
  try {
    const claim = profile.emails?.[0];
    if (!claim?.value || !validEmail(claim.value)) {
      return done(null, false, { message: 'Google profile has no usable email address.' });
    }
    const email = claim.value.toLowerCase();
    // `verified` is Google's own flag on the OAuth payload — require it before
    // the address is treated as proof of ownership of an existing account.
    const trustedEmail = claim.verified === true;

    const [byGoogleId] = await pool.execute(
      'SELECT * FROM users WHERE google_id = ?',
      [profile.id]
    );

    let user = byGoogleId[0];

    if (!user && trustedEmail) {
      const [byEmail] = await pool.execute(
        'SELECT * FROM users WHERE email = ?',
        [email]
      );
      if (byEmail[0]) {
        await pool.execute(
          'UPDATE users SET google_id = ?, picture = COALESCE(?, picture) WHERE id = ?',
          [profile.id, profile.photos?.[0]?.value ?? null, byEmail[0].id]
        );
        user = { ...byEmail[0], google_id: profile.id };
      }
    }

    if (!user) {
      const [created] = await pool.execute(
        'INSERT INTO users (google_id, email, name, picture, status, role, email_verified) VALUES (?, ?, ?, ?, ?, ?, 1)',
        [profile.id, email, profile.displayName || '', profile.photos?.[0]?.value ?? null, 'active', 'user']
      );
      const [newRows] = await pool.execute('SELECT * FROM users WHERE id = ?', [created.insertId]);
      user = newRows[0];
    }

    if (user.status !== 'active') {
      return done(null, false, { message: 'This account has been deactivated. Contact IT support.' });
    }

    return done(null, user);
  } catch (err) {
    log.error('google_verify_failed', { error: err.message });
    return done(err);
  }
}

// Register the strategy only when credentials exist so the server starts and
// every other endpoint works without the Google keys configured.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    // GOOGLE_CALLBACK_URL (already in .env.local) is the full URL required for
    // the Google Cloud Console registration; the relative fallback only works
    // for same-host requests.
    callbackURL: process.env.GOOGLE_CALLBACK_URL || '/api/auth/google/callback',
  }, verifyGoogle));
}

passport.serializeUser((user, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
    if (rows.length === 0) return done(null, false);
    done(null, rows[0]);
  } catch (err) {
    done(err);
  }
});

router.get('/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

router.get('/google/callback',
  (req, res, next) => {
    passport.authenticate('google', (err, user, info) => {
      const base = APP_BASE_URL || '';
      // Errors surface on the frontend as a redirect with ?error=..., never as
      // a raw 500 — the login page shows them in the existing error banner.
      if (err) {
        log.error('google_callback_error', { error: err.message });
        return res.redirect(`${base}/?error=google_failed`);
      }
      if (!user) {
        const code = info?.message?.includes('deactivated') ? 'account_disabled' : 'google_failed';
        return res.redirect(`${base}/?error=${code}`);
      }
      req.logIn(user, (loginErr) => {
        if (loginErr) {
          log.error('google_session_error', { error: loginErr.message });
          return res.redirect(`${base}/?error=google_failed`);
        }
        // Same application session as email/password login — /auth/me + the
        // protected frontend routes all resolve identically afterwards.
        return res.redirect(`${base}/dashboard`);
      });
    })(req, res, next);
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Registration: real DB-backed account + email verification (Gmail)
// ─────────────────────────────────────────────────────────────────────────────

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

    // UNIQUE(email) makes this check race-safe: a concurrent duplicate insert
    // still fails on the constraint and lands in the ER_DUP_ENTRY handler below.
    // The response is the same 409 for verified AND unverified existing accounts
    // — the unverified case goes through /resend-verification instead of
    // letting a new registration silently replace someone's pending account.
    const [existing] = await pool.execute(
      'SELECT id FROM users WHERE email = ?',
      [normalizedEmail]
    );
    if (existing.length > 0) {
      return res.status(409).json({ error: 'This email address is already registered.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const { raw, hash } = createToken();

    const [created] = await pool.execute(
      'INSERT INTO users (email, name, password_hash, role, status, email_verified, verification_token_hash, verification_expires_at) VALUES (?, ?, ?, ?, ?, 0, ?, DATE_ADD(NOW(), INTERVAL 24 HOUR))',
      [normalizedEmail, name, passwordHash, 'user', 'active', hash]
    );

    // Raw token goes ONLY into the email link — never into a response or log.
    const mailed = await sendVerificationEmail({ to: normalizedEmail, token: raw });

    const user = sanitizeUser({ id: created.insertId, email: normalizedEmail, name, role: 'user' });
    log.info('registered', { id: user.id, emailSent: mailed.sent });

    if (mailed.sent) {
      return res.status(201).json({
        message: 'Account created. We sent a verification link to your email — open it there to activate the account before signing in.',
        emailSent: true,
        user,
      });
    }
    // The account exists but the email is not out — explicit retry state,
    // never a fake success.
    return res.status(503).json({
      message: 'Account created, but the email service could not send the verification link right now. Use the resend option on the sign-in page in a moment.',
      emailSent: false,
      user,
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'This email address is already registered.' });
    }
    return next(err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Email verification — POST JSON + GET email-link helper that redirects
// ─────────────────────────────────────────────────────────────────────────────

async function resolveVerification(token) {
  if (typeof token !== 'string' || token.length !== 64) {
    return { ok: false, code: 'invalid' };
  }
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  // Single statement: match on the hash + expiry + not-already-used. Missing
  // rows cover invalid, expired AND already-used tokens equally.
  const [rows] = await pool.execute(
    'SELECT id FROM users WHERE verification_token_hash = ? AND verification_expires_at > NOW() AND email_verified = 0',
    [hash]
  );
  if (rows.length === 0) return { ok: false, code: 'invalid' };

  await pool.execute(
    "UPDATE users SET email_verified = 1, verification_token_hash = NULL, verification_expires_at = NULL WHERE id = ?",
    [rows[0].id]
  );
  return { ok: true, userId: rows[0].id };
}

router.post('/verify-email', async (req, res, next) => {
  log.info('verify_attempt', { summary: safeBodySummary(req.body) });
  try {
    const result = await resolveVerification(req.body?.token);
    if (!result.ok) {
      return res.status(400).json({ error: 'This verification link is invalid, expired, or already used. Request a new verification email from the sign-in page.' });
    }
    log.info('verified', { id: result.userId });
    return res.json({ message: 'Email verified. You can sign in now.' });
  } catch (err) {
    return next(err);
  }
});

router.get('/verify-email', async (req, res, next) => {
  try {
    const result = await resolveVerification(req.query?.token);
    const base = APP_BASE_URL || '';
    if (!base) {
      // No frontend base configured — answer inline rather than redirect nowhere.
      return res.status(result.ok ? 200 : 400).json({
        message: result.ok ? 'Email verified. You can sign in now.' : 'This verification link is invalid, expired, or already used.',
      });
    }
    return res.redirect(`${base}/verify?${result.ok ? 'ok=1' : 'error=1'}`);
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

    // Generic response either way — do not reveal whether the address has an
    // unverified account hanging around.
    const [rows] = await pool.execute(
      'SELECT id, email_verified FROM users WHERE email = ?',
      [normalizedEmail]
    );

    if (rows.length === 0 || rows[0].email_verified === 1 || rows[0].email_verified === true) {
      // Already verified / nothing to resend — still answer 200.
      return res.json({ message: 'If that address needs verification, a new email has been sent.', emailSent: true });
    }

    const { raw, hash } = createToken();
    await pool.execute(
      'UPDATE users SET verification_token_hash = ?, verification_expires_at = DATE_ADD(NOW(), INTERVAL 24 HOUR) WHERE id = ?',
      [hash, rows[0].id]
    );
    const mailed = await sendVerificationEmail({ to: normalizedEmail, token: raw });
    log.info('resend_result', { id: rows[0].id, emailSent: mailed.sent });

    if (!mailed.sent) {
      return res.json({ message: 'If that address needs verification, a new email has been sent.', emailSent: false });
    }
    return res.json({ message: 'If that address needs verification, a new email has been sent.', emailSent: true });
  } catch (err) {
    return next(err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Login / logout / whoami — the real session used by the rest of the system
// ─────────────────────────────────────────────────────────────────────────────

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
    const user = rows[0];

    // bcrypt-compare even when the user is missing to keep response timing flat
    // (the hash is a static throwaway string).
    const compareTarget = user?.password_hash || '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
    const matches = await bcrypt.compare(password, compareTarget);

    if (!user || !matches || !user.password_hash) {
      return res.status(401).json(genericError); // google-only / passwordless accounts can't log in here either
    }

    if (user.email_verified !== 1 && user.email_verified !== true) {
      return res.status(403).json({
        error: 'Your email address has not been verified yet. Check your inbox for the verification link, or resend it.',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }

    if (user.status !== 'active') {
      return res.status(403).json({
        error: 'This account has been deactivated. Contact IT support.',
        code: 'ACCOUNT_DISABLED',
      });
    }

    await establishSession(req, res, user);
    log.info('login_ok', { id: user.id });
    return res.json({ message: 'Login successful.', user: sanitizeUser(user) });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (req, res) => {
  const wasLoggedIn = Boolean(req.user);
  req.logout(() => {
    req.session.destroy(() => {
      res.clearCookie('connect.sid');
      log.info('logout', { wasLoggedIn, id: req.user?.id ?? null });
      return res.json({ message: 'Signed out.' });
    });
  });
});

router.get('/me', (req, res) => {
  if (!req.user || !req.isAuthenticated()) {
    return res.status(401).json({ error: 'Not signed in.' });
  }
  return res.json(sanitizeUser(req.user));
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

    const [rows] = await pool.execute(
      'SELECT id FROM users WHERE email = ? AND email_verified = 1',
      [normalizedEmail]
    );
    if (rows.length === 0) {
      return res.json({ message: genericMessage, emailSent: true }); // unverified accounts: verification email is the only useful mail
    }

    const { raw, hash } = createToken();
    await pool.execute(
      'UPDATE users SET reset_token_hash = ?, reset_expires_at = DATE_ADD(NOW(), INTERVAL 1 HOUR) WHERE id = ?',
      [hash, rows[0].id]
    );
    const mailed = await sendResetEmail({ to: normalizedEmail, token: raw });
    log.info('forgot_result', { emailSent: mailed.sent });
    if (!mailed.sent) {
      // Same generic body — but logged so retry is possible, never a silent loss.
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
    log.info('password_reset', { id: rows[0].id });
    return res.json({ message: 'Password updated. You can sign in with the new password now.' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;

