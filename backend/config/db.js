// config/db.js
const fs = require('fs');
const path = require('node:path');
require('dotenv').config({
  path: path.resolve(__dirname, '..', process.env.ENV_FILE || '.env.local'),
});
const mysql = require('mysql2/promise');
const { createLogger, formatError } = require('../utils/logger');

const dbLog = createLogger('db');
const dbErrLog = createLogger('db');

const poolConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  // The server's session time zone is UTC (NOW() === UTC_TIMESTAMP(), verified),
  // so DATETIME/TIMESTAMP values arrive on the wire as UTC wall-clock strings.
  // mysql2's DEFAULT timezone is 'local', which would parse those strings as
  // Philippine local time and silently shift every timestamp 8 hours into the
  // past (audit_log.created_at, personnel.trashed_at/archived_at/...).
  // Pinning 'Z' means "the wire speaks UTC" — read as the true instant.
  // Business dates are unaffected: dateStrings below returns DATE columns as
  // plain strings, and no Date object is ever bound as a query parameter.
  timezone: 'Z',
  // Return DATE columns as plain "YYYY-MM-DD" strings instead of JS Date
  // objects. mysql2 builds Date objects in the server's local timezone, which
  // shifted dates one day off (e.g. 2011-06-01 → May 31) once serialized and
  // re-formatted in UTC downstream. Strings pass through untouched.
  dateStrings: ['DATE'],
};

// Only add SSL if a CA cert path is provided (i.e. connecting to Aiven)
if (process.env.DB_SSL_CA) {
  poolConfig.ssl = {
    ca: fs.readFileSync(process.env.DB_SSL_CA),
  };
}

const pool = mysql.createPool(poolConfig);

// =========================================================================
// QUERY INSTRUMENTATION
// =========================================================================
// Wraps every pool/connection query with DEBUG-level timing and ERROR-level
// failure logging. No behavior changes — the original query result/error is
// returned untouched. The caller's correlation id is pulled automatically
// from AsyncLocalStorage (see utils/logger.js / middleware/requestLogger.js),
// so db entries carry the same `req=...` as the HTTP request that caused them.

const MAX_SQL_LOG = 400;

function summariseSql(sql, values) {
  let text = typeof sql === 'string' ? sql : String(sql);
  if (text.length > MAX_SQL_LOG) {
    text = `${text.slice(0, MAX_SQL_LOG)}…`;
  }
  // Parameter values can contain personal data; log only their count/shape.
  const valuesCount = Array.isArray(values) ? values.length : 0;
  return { sql: text, params: valuesCount };
}

function wrapQuery(fn) {
  return function loggedQuery(sql, values, ...rest) {
    const startedAt = process.hrtime.bigint();
    const summary = summariseSql(sql, values);

    const result = fn.call(this, sql, values, ...rest);

    Promise.resolve(result)
      .then((value) => {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
        const rows = Array.isArray(value) && value[0]
          ? (Array.isArray(value[0]) ? value[0].length : 1)
          : undefined;
        dbLog.debug('query_ok', {
          ...summary,
          durationMs: Math.round(durationMs * 10) / 10,
          rows,
        });
        return value;
      })
      .catch((err) => {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
        dbErrLog.error('query_failed', {
          ...summary,
          durationMs: Math.round(durationMs * 10) / 10,
          error: formatError(err),
        });
        throw err;
      });

    return result;
  };
}

// Wraps a connection handed out by the pool so `connection.query()` /
// `connection.execute()` are traced too (transactions use these).
function wrapConnection(connection) {
  if (!connection || connection.__loggedQuery) return connection;
  connection.query = wrapQuery(connection.query);
  connection.execute = wrapQuery(connection.execute);
  connection.__loggedQuery = true;
  return connection;
}

// Make wrapping idempotent so repeated requires never double-log.
if (typeof pool.__loggedQuery === 'undefined') {
  pool.query = wrapQuery(pool.query);
  pool.execute = wrapQuery(pool.execute);

  const originalGetConnection = pool.getConnection.bind(pool);
  pool.getConnection = async (...args) => {
    const connection = await originalGetConnection(...args);
    return wrapConnection(connection);
  };

  pool.__loggedQuery = true;
}

async function testConnection() {
  try {
    const conn = await pool.getConnection();
    dbLog.info('db_connected', {
      database: process.env.DB_NAME,
      host: process.env.DB_HOST,
    });
    conn.release();
  } catch (err) {
    dbErrLog.error('db_connect_failed', {
      database: process.env.DB_NAME,
      host: process.env.DB_HOST,
      error: formatError(err),
    });
  }
}

module.exports = { pool, testConnection };