require('dotenv').config({ path: process.env.ENV_FILE || '.env.local' });

const express = require('express');
const cors = require('cors')
const session = require('express-session');
const passport = require('passport');
const authRoutes = require('./middleware/auth');
const employeeRoutes = require('./routes/employeeRoutes');
const lookupRoutes = require('./routes/lookupRoutes');
const activityLogRoutes = require('./routes/activityLogRoutes');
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
// Vite can pick arbitrary ports, and devs frequently switch LAN IPs.
const corsOriginCheck = (origin, callback) => {
  if (!origin) return callback(null, true);
  if (extraOrigins.includes(origin)) return callback(null, true);
  if (/^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+):\d+$/.test(origin)) {
    return callback(null, true);
  }
  return callback(null, false);
};

app.use(cors({
  origin: corsOriginCheck,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
}));

app.use(express.json());

// Fail fast: an unset session secret means every session is guessable, so the
// server refuses to start rather than silently running with a hardcoded one.
if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is not set. Add it to .env.local (openssl rand -hex 32), never a default value.');
}

// Session middleware for passport — the cookie IS the login session; the
// frontend holds no token of its own.
app.use(session({
  secret: process.env.SESSION_SECRET,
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

// Auth routes (register, PIN verification, login, logout, password reset)
app.use('/api/auth', authRoutes);
app.use('/api', employeeRoutes);
app.use('/api', lookupRoutes);
app.use('/api', activityLogRoutes);

// Final safety net: records any exception that escaped without a response.
app.use(errorHandler);

module.exports = app;
