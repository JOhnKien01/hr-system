const path = require('node:path');
const fs = require('node:fs');

// Resolve the env file relative to this file, not the shell's cwd, so the
// server starts the same way from the repo root or from backend/.
require('dotenv').config({
  path: path.resolve(__dirname, process.env.ENV_FILE || '.env.local'),
  override: true,
});

const express = require('express');
const cors = require('cors')
const session = require('express-session');
const passport = require('passport');
const authRoutes = require('./middleware/auth');
const employeeRoutes = require('./routes/employeeRoutes');
const tagRoutes = require('./routes/tagRoutes');
const activityLogRoutes = require('./routes/activityLogRoutes');
const accountRoutes = require('./routes/accountRoutes');
const securityPasscodeRoutes = require('./routes/securityPasscodeRoutes');
const adminRoutes = require('./routes/adminRoutes');
const auditHistoryRoutes = require('./routes/auditHistoryRoutes');
const bugReportRoutes = require('./routes/bugReportRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const positionHistoryRoutes = require('./routes/positionHistoryRoutes');
const backupRoutes = require('./routes/backupRoutes');
const requestLogger = require('./middleware/requestLogger');
const { isAllowedOrigin } = require('./utils/origins');
const errorHandler = requestLogger.errorHandler;

const app = express();

// Security headers (HSTS, X-Frame-Options, X-Content-Type-Options, etc.).
// CSP is handled by the frontend meta tag, so it is disabled here to keep
// a single source of truth.
const helmet = require('helmet');
app.use(helmet({
  contentSecurityPolicy: false,
  frameguard: { action: 'deny' },
}));

// Origin policy (CORS + WebSocket) lives in utils/origins.js so both stay in sync.
app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
}));

// Correlation ids, access logs and the request-id AsyncLocalStorage context.
// Registered before the body parser so parse failures also carry an id.
app.use(requestLogger);

// Lightweight readiness probe for local/desktop startup orchestration.
// Confirms the process is serving and can reach the database, and reports
// which build answered: an operator comparing the installed version with the
// version here can tell a stale service from a broken database.
//
// The installed build gets APP_VERSION from the generated .env (init-config.ps1
// writes it). A dev run has no such key, so it falls back to the repository
// package.json - that file is not readable from the packaged app, which is why
// the env file is the primary source.
function resolveAppVersion() {
  const fromEnv = String(process.env.APP_VERSION || '').trim();
  if (fromEnv) return fromEnv;
  try {
    return require(path.join(__dirname, '..', 'package.json')).version || null;
  } catch {
    return null;
  }
}

const APP_VERSION = resolveAppVersion();

app.get('/api/health', async (req, res) => {
  const dbHost = process.env.DB_HOST || 'localhost';
  const dbPort = process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306;
  const dbName = process.env.DB_NAME || 'hris';
  const database = { ok: false, host: dbHost, port: dbPort, name: dbName };
  const body = {
    ok: false,
    version: APP_VERSION,
    environment: process.env.NODE_ENV || 'development',
    database,
  };
  try {
    const { pool } = require('./config/db');
    await Promise.race([
      pool.query('SELECT 1 AS ok'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    database.ok = true;
    // Latest row of the auto-migration ledger (utils/autoMigrate.js). A missing
    // table only means this build has not migrated the database yet, so it is
    // reported, never thrown.
    try {
      const [rows] = await pool.query(
        'SELECT filename, applied_at FROM schema_migrations ORDER BY applied_at DESC, filename DESC LIMIT 1'
      );
      database.schema = {
        tracked: true,
        lastMigration: rows.length
          ? { filename: rows[0].filename, appliedAt: rows[0].applied_at }
          : null,
      };
    } catch {
      database.schema = { tracked: false, lastMigration: null };
    }
    body.ok = true;
    return res.status(200).json(body);
  } catch (err) {
    database.error = String(err?.message || 'database unreachable');
    return res.status(503).json(body);
  }
});

// Fail fast: an unset session secret means every session is guessable, so the
// server refuses to start rather than silently running with a hardcoded one.
if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is not set. Add it to the selected env file (.env.local / .env.test) (openssl rand -hex 32), never a default value.');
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
// Bug reports carry base64 attachments and parse their own larger JSON body.
app.use('/api', bugReportRoutes);

app.use(express.json());

// Auth routes (register, PIN verification, login, logout, password reset)
app.use('/api/auth', authRoutes);
// Account Settings (profile, password, login-email change)
app.use('/api/account', accountRoutes);
// Per-user Security Passcode (application unlock + lock settings)
app.use('/api/account', securityPasscodeRoutes);
// Admin-only user management
app.use('/api/admin', adminRoutes);
app.use('/api', employeeRoutes);
// Shared personnel tags (Plantilla Employee + COS/JO)
app.use('/api', tagRoutes);
app.use('/api', activityLogRoutes);
app.use('/api', notificationRoutes);
// Position Title History (plantilla items, current/previous holders, detail)
app.use('/api', positionHistoryRoutes);
// Admin-only encrypted local backups
app.use('/api/backups', backupRoutes);

// Serve the built frontend (frontend/dist) so the desktop window and LAN clients
// load the UI from the same origin as the API (see docs/DEPLOYMENT_GUIDE.md §1).
// Only activated when the build output exists, so dev (Vite) keeps working.
// Resolve the built frontend directory defensively. In dev it sits next to
// backend/; in a packaged install it lives under process.resourcesPath.
// Trying several candidate locations keeps the UI serving even if the
// packaged layout differs slightly (see desktop/main.js resolveAssetPath).
const frontendDistCandidates = [
  path.join(__dirname, '..', 'frontend', 'dist'),
  path.join(process.resourcesPath || '', 'frontend', 'dist'),
  path.join(process.resourcesPath || '', 'app', 'frontend', 'dist'),
];
const frontendDistDir = frontendDistCandidates.find((dir) =>
  fs.existsSync(path.join(dir, 'index.html'))
);
if (frontendDistDir) {
  console.log(`Serving frontend from ${frontendDistDir}`);
  app.use(express.static(frontendDistDir));
  // SPA fallback: client-side routes return index.html. API routes are already
  // mounted above, so /api/* never reaches this handler. Express 5 no longer
  // accepts the '*' path pattern, so use a trailing middleware instead.
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDistDir, 'index.html'), (err) => {
      if (err) next(err);
    });
  });
}

// Final safety net: records any exception that escaped without a response.
app.use(errorHandler);

module.exports = app;
