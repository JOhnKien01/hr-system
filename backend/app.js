require('dotenv').config();

const express = require('express');
const cors = require('cors')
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

// Log every request lifecycle with a correlation id (reused from the
// client's X-Request-Id header when present). Registered before body parsing
// so even malformed-JSON requests are traced.
app.use(requestLogger);

app.use(express.json());

app.get('/', (req, res) => {
  res.json({ message: 'Backend is running!' });
});

app.use('/api/auth', authRoutes);
app.use('/api', employeeRoutes);
app.use('/api', lookupRoutes);
app.use('/api', activityLogRoutes);

// Final safety net: records any exception that escaped without a response.
app.use(errorHandler);

module.exports = app;