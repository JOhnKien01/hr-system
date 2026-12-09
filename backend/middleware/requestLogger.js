// middleware/requestLogger.js
//
// Express middleware that gives every request a correlation id, logs the
// request lifecycle (start + finished response with status/duration), and
// provides the global error handler that records unexpected exceptions with
// their full stack trace.
//
// A caller may supply its own id via the X-Request-Id header (the frontend
// does this), which lets one id trace a user action from browser → API →
// DB → response.
//
// The id is seeded into AsyncLocalStorage so controllers, validators, and the
// query logs in config/db.js all see the same `req=...` without any plumbing.

const crypto = require('node:crypto');
const { createLogger, runWithRequestId, formatError } = require('../utils/logger');

const log = createLogger('http');

// Secrets routinely travel in the query string (e.g. the emailed
// confirm-email-change token). Mask the value of any sensitive parameter
// before a URL reaches the log; the parameter name stays visible so the
// request is still diagnosable.
const SENSITIVE_QUERY_PARAM = /([?&](?:token|key|secret|password|passcode|code)=)[^&#]*/gi;

function redactUrl(url) {
  return String(url || '').replace(SENSITIVE_QUERY_PARAM, `$1[redacted]`);
}

// Truncate/sanitize a query string for the log (query params are echoed in
// the log but bounded to 500 chars to avoid flooding the console).
function safeQuery(url) {
  const idx = url.indexOf('?');
  if (idx === -1) return null;
  const query = url.slice(idx + 1);
  return query.length > 500 ? `${query.slice(0, 500)}…` : query;
}

function requestLogger(req, res, next) {
  // Reuse a client-supplied id to keep end-to-end traces on one id.
  const requestId =
    String(req.headers['x-request-id'] || '').trim() ||
    crypto.randomBytes(8).toString('hex');

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();
  const method = req.method;
  const path = redactUrl(req.originalUrl || req.url);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const roundedMs = Math.round(durationMs * 10) / 10;
    const status = res.statusCode;

    // 2xx/3xx → info, 4xx → warn, 5xx → error.
    const entry = {
      id: requestId,
      method,
      path,
      status,
      durationMs: roundedMs,
    };
    if (status >= 500) log.error('request_error', entry);
    else if (status >= 400) log.warn('request_rejected', entry);
    else log.info('request_end', entry);
  });

  // Seed AsyncLocalStorage so everything downstream (including the start
  // line) logs the same id.
  return runWithRequestId(requestId, () => {
    log.info('request_start', {
      id: requestId,
      method,
      path,
      query: safeQuery(path),
      ip: req.ip,
    });
    next();
  });
}

// Express error handler — only reached for errors that fell through without
// a response. Records the full stack, then replies (without leaking details).
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  log.error('unhandled_error', {
    id: req.requestId || null,
    method: req.method,
    path: redactUrl(req.originalUrl || req.url),
    error: formatError(err),
  });

  if (res.headersSent) return next(err);
  return res.status(500).json({ error: 'Internal server error' });
}

module.exports = requestLogger;
module.exports.errorHandler = errorHandler;