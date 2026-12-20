// Persist express-session sessions in MySQL so a backend restart does not
// sign everyone out. The default MemoryStore is ephemeral: on a local
// deployment the backend process restarts (updates, reboots) and every
// otherwise-valid session would vanish. One store class, one small table;
// the cookie behaviour itself is unchanged (httpOnly, 7 days) and a logout
// destroys the row server-side like any session store does.
const { pool } = require('../config/db');
// Extend the library's Store base (an EventEmitter): it implements the
// regenerate/load plumbing passport's login rotates the session ID through.
const SessionStoreBase = require('express-session/session/store');

const STORE_TABLE = 'hris_sessions';

// Purge expired rows on a low-frequency timer instead of per request; a read
// never returns an expired row anyway.
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;

// Same window as the login cookie in app.js, used when a session row carries
// no explicit expiry ("until the browser closes").
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// Browser-session cookies (remember-me off) carry no Expires, so the DB row
// used a 7-day fallback that outlived the cookie. Use a short TTL instead so
// orphaned rows are swept within a day (audit #35).
const BROWSER_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

class MySqlSessionStore extends SessionStoreBase {
  constructor() {
    super();
    // Fail fast like the SESSION_SECRET policy: a store that cannot
    // initialise means login sessions cannot persist as intended.
    this.ready = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS ${STORE_TABLE} (
          session_id VARCHAR(64) NOT NULL PRIMARY KEY,
          data MEDIUMTEXT NOT NULL,
          expires DATETIME NOT NULL,
          INDEX idx_${STORE_TABLE}_expires (expires)
        )
      `);
    })();

    this.timer = setInterval(() => {
      pool.query(`DELETE FROM ${STORE_TABLE} WHERE expires < NOW()`)
        .catch(() => { /* sweep is opportunistic; reads ignore expired rows */ });
    }, SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  async get(sid, callback) {
    try {
      await this.ready;
      const [rows] = await pool.query(
        `SELECT data FROM ${STORE_TABLE} WHERE session_id = ? AND expires > NOW()`,
        [sid],
      );
      callback?.(null, rows.length ? JSON.parse(rows[0].data) : null);
    } catch (err) {
      callback?.(err);
    }
  }

  async set(sid, session, callback) {
    try {
      await this.ready;
      const expireAt = session?.cookie?.expires
        ? new Date(session.cookie.expires)
        : new Date(Date.now() + BROWSER_SESSION_TTL_MS);
      await pool.query(
        `REPLACE INTO ${STORE_TABLE} (session_id, data, expires) VALUES (?, ?, ?)`,
        [sid, JSON.stringify(session), expireAt],
      );
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  async touch(sid, session, callback) {
    try {
      await this.ready;
      const expires = session?.cookie?.expires
        ? new Date(session.cookie.expires)
        : new Date(Date.now() + BROWSER_SESSION_TTL_MS);
      await pool.query(
        `UPDATE ${STORE_TABLE} SET expires = ? WHERE session_id = ?`,
        [expires, sid],
      );
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  async destroy(sid, callback) {
    try {
      await this.ready;
      await pool.query(`DELETE FROM ${STORE_TABLE} WHERE session_id = ?`, [sid]);
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  async all(callback) {
    try {
      await this.ready;
      const [rows] = await pool.query(
        `SELECT data FROM ${STORE_TABLE} WHERE expires > NOW()`,
      );
      callback?.(null, rows.map((row) => JSON.parse(row.data)));
    } catch (err) {
      callback?.(err);
    }
  }
}

// Revoke every stored session that belongs to a user, optionally sparing the
// caller's own session (a password change keeps the browser that made the
// change signed in). Passport stores the user id at `session.passport.user`;
// rows are matched in JS because the payload is a TEXT column and one malformed
// row must not break the whole revocation. Returns the number of rows removed.
async function destroyUserSessions(userId, { exceptSessionId = null } = {}) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) return 0;

  const [rows] = await pool.query(
    `SELECT session_id, data FROM ${STORE_TABLE} WHERE expires > NOW()`,
  );

  const doomed = [];
  for (const row of rows) {
    if (exceptSessionId && row.session_id === exceptSessionId) continue;
    let parsed;
    try {
      parsed = JSON.parse(row.data);
    } catch {
      continue;
    }
    if (parsed?.passport?.user === undefined) continue;
    if (String(parsed.passport.user) === String(id)) doomed.push(row.session_id);
  }

  if (doomed.length === 0) return 0;
  await pool.query(
    `DELETE FROM ${STORE_TABLE} WHERE session_id IN (${doomed.map(() => '?').join(',')})`,
    doomed,
  );
  return doomed.length;
}

// Returns the account's tracked session id, or null when there is none. Uses
// the current_session_id column instead of scanning every session row, so
// legacy/pre-migration rows and stale ids never lock a user out. A tracked id
// that no longer has a live row is treated as stale and cleared.
async function getActiveSessionId(userId) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [userRows] = await pool.query(
    'SELECT current_session_id FROM users WHERE id = ?',
    [id],
  );
  const sid = userRows.length ? userRows[0].current_session_id : null;
  if (!sid) return null;
  const [rows] = await pool.query(
    `SELECT session_id FROM ${STORE_TABLE} WHERE session_id = ? AND expires > NOW()`,
    [sid],
  );
  if (rows.length === 0) {
    // Stale tracked id — clear it so the user can sign in again.
    await pool.execute('UPDATE users SET current_session_id = NULL WHERE id = ? AND current_session_id = ?', [id, sid]);
    return null;
  }
  return sid;
}

// Backwards-compatible boolean form used by callers that only need the answer.
async function hasActiveSession(userId) {
  return Boolean(await getActiveSessionId(userId));
}

async function setUserCurrentSession(userId, sessionId) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) return;
  await pool.execute(
    'UPDATE users SET current_session_id = ? WHERE id = ?',
    [sessionId || null, id],
  );
}

async function clearUserCurrentSession(userId, sessionId = null) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) return;
  if (sessionId) {
    await pool.execute(
      'UPDATE users SET current_session_id = NULL WHERE id = ? AND current_session_id = ?',
      [id, sessionId],
    );
  } else {
    await pool.execute('UPDATE users SET current_session_id = NULL WHERE id = ?', [id]);
  }
}

module.exports = MySqlSessionStore;
module.exports.STORE_TABLE = STORE_TABLE;
module.exports.destroyUserSessions = destroyUserSessions;
module.exports.getActiveSessionId = getActiveSessionId;
module.exports.hasActiveSession = hasActiveSession;
module.exports.setUserCurrentSession = setUserCurrentSession;
module.exports.clearUserCurrentSession = clearUserCurrentSession;
