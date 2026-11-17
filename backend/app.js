const path = require('node:path');

// Resolve the env file relative to this file, not the shell's cwd, so the
// server starts the same way from the repo root or from backend/.
require('dotenv').config({
  path: path.resolve(__dirname, process.env.ENV_FILE || '.env.local'),
});

const express = require('express');
const cors = require('cors')
const session = require('express-session');
const passport = require('passport');
const authRoutes = require('./middleware/auth');
const employeeRoutes = require('./routes/employeeRoutes');
const activityLogRoutes = require('./routes/activityLogRoutes');
const accountRoutes = require('./routes/accountRoutes');
const securityPasscodeRoutes = require('./routes/securityPasscodeRoutes');
const auditHistoryRoutes = require('./routes/auditHistoryRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const positionHistoryRoutes = require('./routes/positionHistoryRoutes');
const requestLogger = require('./middleware/requestLogger');
const errorHandler = requestLogger.errorHandler;

const app = express();

// Extra origins can be injected at runtime via CORS_ORIGINS (comma-separated),
// so deployments no longer need to edit this file every time an IP changes.
const extraOrigins = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Accept localhost/LAN origins on any port plus any explicit CORS_ORIGINS —
// Vite can pick arbitrary ports, and devs frequently switch LAN IPs. The
// private ranges cover 192.168/16, 10/8 and 172.16–31/12.
const PRIVATE_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/;
const corsOriginCheck = (origin, callback) => {
  if (!origin) return callback(null, true);
  if (extraOrigins.length > 0) {
    // Explicit allow-list mode: only the configured origins are accepted,
    // so a deployment that sets CORS_ORIGINS is not also open to every
    // localhost/LAN address (audit #30).
    return extraOrigins.includes(origin)
      ? callback(null, true)
      : callback(null, false);
  }
  // Dev-friendly mode: accept localhost/LAN origins on any port.
  if (PRIVATE_ORIGIN.test(origin)) return callback(null, true);
  return callback(null, false);
};

app.use(cors({
  origin: corsOriginCheck,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
}));

// Correlation ids, access logs and the request-id AsyncLocalStorage context.
// Registered before the body parser so parse failures also carry an id.
app.use(requestLogger);

// Lightweight readiness probe for local/desktop startup orchestration.
// Confirms the process is serving and can reach the database.
app.get('/api/health', async (req, res) => {
  try {
    const { pool } = require('./config/db');
    await Promise.race([
      pool.query('SELECT 1 AS ok'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ ok: false });
  }
});

// Fail fast: an unset session secret means every session is guessable, so the
// server refuses to start rather than silently running with a hardcoded one.
if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is not set. Add it to .env.local (openssl rand -hex 32), never a default value.');
}

// Sessions live in MySQL (utils/sessionStore.js) so a backend restart keeps
// every valid login alive — the default MemoryStore would sign everyone out
// on any process restart, which reads as "the system logs me out by itself".
const SessionStore = require('./utils/sessionStore');

// Session middleware for passport — the cookie IS the login session; the
// frontend holds no token of its own.
app.use(session({
  secret: process.env.SESSION_SECRET,
  store: new SessionStore(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true, // never readable from JS — kills any XSS session theft
    sameSite: 'lax', // blocks most CSRF while staying usable on a plain-HTTP LAN
    secure: process.env.SESSION_COOKIE_SECURE === '1', // production: set to 1 behind HTTPS
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  },
}));

// Rate limiting lives on the individual auth routes themselves (see
// middleware/auth.js) so login/register/forgot get their own buckets instead
// of one shared budget across the whole /api/auth family.

// Initialize passport and session
app.use(passport.initialize());
app.use(passport.session());

// Certificate history stores the generated document alongside the audit row,
// so its requests carry base64 file content and parse their own larger JSON
// bodies. Mounted before the global parser on purpose.
app.use('/api', auditHistoryRoutes);

app.use(express.json());

// Auth routes (register, PIN verification, login, logout, password reset)
app.use('/api/auth', authRoutes);
// Account Settings (profile, password, login-email change)
app.use('/api/account', accountRoutes);
// Per-user Security Passcode (application unlock + lock settings)
app.use('/api/account', securityPasscodeRoutes);
app.use('/api', employeeRoutes);
app.use('/api', activityLogRoutes);
app.use('/api', notificationRoutes);
// Position Title History (plantilla items, current/previous holders, detail)
app.use('/api', positionHistoryRoutes);

// Final safety net: records any exception that escaped without a response.
app.use(errorHandler);

module.exports = app;
