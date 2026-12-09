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

// The application runs on Philippine time. Asia/Manila is a fixed UTC+8 with
// no DST, so the offset is safe to state explicitly — the database has no
// time zone tables loaded, so named zones cannot be used in SET time_zone.
const APP_TIMEZONE_OFFSET = '+08:00';

const poolConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  host: process.env.DB_HOST,
  port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
  database: process.env.DB_NAME,
  // The wire speaks the *session* time zone: MySQL renders a TIMESTAMP in the
  // session zone before sending it. Every session is pinned to
  // APP_TIMEZONE_OFFSET below, so the wire always carries Philippine
  // wall-clock strings and reading them back as the same offset yields the
  // true instant.
  //
  // Reading them back as UTC ('Z') is what broke the History Logs: the
  // office MySQL's session zone is Asia/Manila, so a login at 09:36 was sent
  // as "09:36" and read as 09:36Z — 8 hours late — which the frontend then
  // converted to Philippine time again.
  //
  // Business dates are unaffected: dateStrings below returns DATE columns as
  // plain strings, and no Date object is ever bound as a query parameter.
  timezone: APP_TIMEZONE_OFFSET,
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

// Pin every connection's session to Philippine time. The server renders
// TIMESTAMP values in the session time zone, so without this the wire would
// carry whatever zone the server happens to run in (Asia/Manila on the
// office MySQL, UTC on Aiven) while `timezone` above claims Philippine
// time. The SET is queued on the connection as it is created, so it always
// runs before that connection's first query.
pool.on('connection', (connection) => {
  connection.query(`SET time_zone = '${APP_TIMEZONE_OFFSET}'`, (err) => {
    if (err) {
      dbErrLog.error('db_set_timezone_failed', { error: formatError(err) });
    }
  });
});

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
        const isDup = err && (err.code === 'ER_DUP_ENTRY' || /Duplicate entry/i.test(err.message || ''));
        const logFn = isDup ? dbLog.debug : dbErrLog.error;
        logFn(isDup ? 'query_duplicate_key' : 'query_failed', {
          ...summary,
          durationMs: Math.round(durationMs * 10) / 10,
          error: formatError(err),
        });
        // Deliberately NOT re-thrown here: this is a side promise that nobody
        // awaits, so re-throwing would surface as an UNHANDLED REJECTION and
        // kill the whole server (Node >= 15 exits on unhandled rejections).
        // The rejection the CALLER sees is the original `result` promise,
        // which it handles in its own try/catch.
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
    const [rows] = await conn.query('SELECT @@session.time_zone AS tz');
    const sessionTz = rows[0] && rows[0].tz;
    dbLog.info('db_connected', {
      database: process.env.DB_NAME,
      host: process.env.DB_HOST,
      timeZone: sessionTz,
    });
    // Timestamps are read back as Philippine time, so the session has to run
    // in that zone too. If the pin did not take, every timestamp would be
    // off by the server's offset — say so loudly instead of serving wrong
    // times quietly.
    if (sessionTz !== APP_TIMEZONE_OFFSET) {
      dbErrLog.error('db_session_timezone_mismatch', {
        expected: APP_TIMEZONE_OFFSET,
        actual: sessionTz,
      });
    }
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