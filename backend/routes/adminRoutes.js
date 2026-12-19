const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { requireSession } = require('../middleware/auth');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { destroyUserSessions, clearUserCurrentSession } = require('../utils/sessionStore');
const {
  MODULES,
  ACCESS_LEVELS,
  ROLES,
  defaultPermissions,
  mergePermissions,
  accessLevelFromPermissions,
} = require('../utils/permissions');
const { logSystemEvent } = require('../utils/auditLogger');
const { publish } = require('../utils/realtime');

const router = express.Router();
const log = createLogger('admin');
const execFileAsync = promisify(execFile);

// Name fixed in installer/scripts/install-service.ps1; never taken from input.
const SERVICE_NAME = 'HRIS-Backend';

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return next();
}

router.use(requireSession, requireAdmin);

router.get('/users', async (_req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT u.id, u.email, u.name, u.first_name, u.last_name, u.role, u.status, u.email_verified, u.picture, u.created_at, u.updated_at, u.last_login_at,
              (u.password_hash IS NOT NULL AND u.password_hash <> '') AS has_password,
              COALESCE((
                SELECT JSON_ARRAYAGG(JSON_OBJECT(
                  'provider', p.provider,
                  'provider_email', p.provider_email,
                  'provider_email_verified', p.provider_email_verified
                ))
                FROM user_auth_providers p
                WHERE p.user_id = u.id
              ), JSON_ARRAY()) AS linked_providers
         FROM users u
        ORDER BY u.created_at DESC, u.id DESC`
    );
    return res.json({ users: rows });
  } catch (err) {
    return next(err);
  }
});

router.delete('/users/:id', requirePasscodeForDestructiveAction, async (req, res, next) => {
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }
  if (userId === Number(req.user.id)) {
    return res.status(400).json({ error: 'You cannot delete your own account.' });
  }

  try {
    const [existing] = await pool.execute(
      'SELECT id, email, role FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    await destroyUserSessions(userId);
    await clearUserCurrentSession(userId);
    const [result] = await pool.execute('DELETE FROM users WHERE id = ?', [userId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    log.info('admin_user_deleted', {
      adminId: req.user.id,
      deletedUserId: userId,
      deletedEmail: existing[0].email,
      deletedRole: existing[0].role,
    });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.patch('/users/:id/status', requirePasscodeForDestructiveAction, async (req, res, next) => {
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }
  if (userId === Number(req.user.id)) {
    return res.status(400).json({ error: 'You cannot change your own account status.' });
  }

  const nextStatus = String(req.body?.status || '').trim().toLowerCase();
  if (!['active', 'inactive'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Status must be active or inactive.' });
  }

  try {
    const [existing] = await pool.execute(
      'SELECT id, email, role, status FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (existing[0].role === 'admin' && nextStatus === 'inactive') {
      const [admins] = await pool.execute(
        "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND status = 'active'"
      );
      if (Number(admins[0]?.count || 0) <= 1) {
        return res.status(400).json({ error: 'At least one active admin account is required.' });
      }
    }

    const [result] = await pool.execute(
      'UPDATE users SET status = ?, updated_at = NOW() WHERE id = ?',
      [nextStatus, userId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (nextStatus === 'inactive') {
      await destroyUserSessions(userId);
    await clearUserCurrentSession(userId);
    }

    log.info('admin_user_status_changed', {
      adminId: req.user.id,
      targetUserId: userId,
      targetEmail: existing[0].email,
      from: existing[0].status,
      to: nextStatus,
    });
    return res.json({ ok: true, id: userId, status: nextStatus });
  } catch (err) {
    return next(err);
  }
});

router.get('/users/:id/permissions', async (req, res, next) => {
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }
  try {
    const [existing] = await pool.execute(
      'SELECT id, role FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const role = existing[0].role;
    const [overrides] = await pool.execute(
      'SELECT module, action, allowed FROM user_permissions WHERE user_id = ?',
      [userId]
    );
    const permissions = mergePermissions(role, overrides);
    return res.json({
      userId,
      role,
      modules: MODULES,
      permissions,
      defaults: defaultPermissions(role),
      accessLevels: ACCESS_LEVELS,
      roles: ROLES,
    });
  } catch (err) {
    return next(err);
  }
});

router.put('/users/:id/permissions', requirePasscodeForDestructiveAction, async (req, res, next) => {
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }
  const incoming = req.body?.permissions;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    return res.status(400).json({ error: 'permissions object is required.', fields: { permissions: 'Required' } });
  }

  try {
    const [existing] = await pool.execute(
      'SELECT id, role FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const role = existing[0].role;

    if (userId === req.user?.id) {
      return res.status(400).json({ error: 'You cannot edit your own permissions.' });
    }

    // Validate and normalize the incoming payload against the known module/action set.
    const normalized = [];
    for (const [module, actions] of Object.entries(incoming)) {
      if (!MODULES[module]) {
        return res.status(400).json({ error: `Unknown module: ${module}.` });
      }
      if (!actions || typeof actions !== 'object' || Array.isArray(actions)) {
        return res.status(400).json({ error: `Invalid actions for module ${module}.` });
      }
      for (const action of MODULES[module].actions) {
        if (typeof actions[action] === 'undefined') continue;
        normalized.push({ module, action, allowed: Boolean(actions[action]) });
      }
      for (const action of Object.keys(actions)) {
        if (!MODULES[module].actions.includes(action)) {
          return res.status(400).json({ error: `Unknown action ${action} for module ${module}.` });
        }
      }
    }

    // Sparse overrides only: store a row when the requested value differs from the
    // role default, so the table holds genuine restrictions/grants rather than
    // a full copy of the default permission set (which mergePermissions already
    // applies on top of defaultPermissions(role)).
    const roleDefaults = defaultPermissions(role);
    const overrides = normalized.filter((entry) => {
      const def = roleDefaults?.[entry.module]?.[entry.action];
      return Boolean(def) !== Boolean(entry.allowed);
    });

    await pool.execute('DELETE FROM user_permissions WHERE user_id = ?', [userId]);
    for (const entry of overrides) {
      await pool.execute(
        'INSERT INTO user_permissions (user_id, module, action, allowed) VALUES (?, ?, ?, ?)',
        [userId, entry.module, entry.action, entry.allowed ? 1 : 0]
      );
    }

    const [storedOverrides] = await pool.execute(
      'SELECT module, action, allowed FROM user_permissions WHERE user_id = ?',
      [userId]
    );
    const permissions = mergePermissions(role, storedOverrides);
    await logSystemEvent({
      action: 'user_permissions_updated',
      description: `Updated permissions for user ${userId}`,
      actor: req.user?.email || 'admin',
    });
    publish('account.permissions_changed', { userId });
    return res.json({ ok: true, userId, permissions });
  } catch (err) {
    return next(err);
  }
});

router.post('/users/:id/permissions/reset', requirePasscodeForDestructiveAction, async (req, res, next) => {
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }
  try {
    const [existing] = await pool.execute(
      'SELECT id, role FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (userId === req.user?.id) {
      return res.status(400).json({ error: 'You cannot reset your own permissions.' });
    }
    await pool.execute('DELETE FROM user_permissions WHERE user_id = ?', [userId]);
    const overrides = [];
    const permissions = mergePermissions(existing[0].role, overrides);
    await logSystemEvent({
      action: 'user_permissions_reset',
      description: `Reset permissions for user ${userId}`,
      actor: req.user?.email || 'admin',
    });
    publish('account.permissions_changed', { userId });
    return res.json({ ok: true, userId, permissions });
  } catch (err) {
    return next(err);
  }
});

router.patch('/users/:id/role', requirePasscodeForDestructiveAction, async (req, res, next) => {
  const userId = Number(req.params.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user id.' });
  }
  const newRole = String(req.body?.role || '').trim();
  const allowedRoles = ['user', 'admin'];
  if (!allowedRoles.includes(newRole)) {
    return res.status(400).json({ error: 'Invalid role.', fields: { role: 'Invalid role' } });
  }
  try {
    const [existing] = await pool.execute(
      'SELECT id, role, email FROM users WHERE id = ? LIMIT 1',
      [userId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (userId === req.user?.id) {
      return res.status(400).json({ error: 'You cannot change your own role.' });
    }
    // Allow demoting an admin to a regular user, but never the last admin
    // (would lock everyone out) and never yourself.
    if (existing[0].role === 'admin' && newRole !== 'admin') {
      const [[{ c: adminCount }]] = await pool.execute(
        "SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'"
      );
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Cannot demote the last administrator.' });
      }
    }
    const oldRole = existing[0].role;
    await pool.execute('UPDATE users SET role = ? WHERE id = ?', [newRole, userId]);
    await logSystemEvent({
      action: 'user_role_changed',
      description: `${existing[0].email}: ${oldRole} -> ${newRole}`,
      actor: req.user?.email || 'admin',
    });
    publish('account.permissions_changed', { userId });
    return res.json({ ok: true, userId, role: newRole });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// Configuration view (Settings -> Configuration)
//
// Read-only, admin-only operational information. Nothing here may return a
// secret: the database password, SESSION_SECRET and BACKUP_ENCRYPTION_KEY are
// never read, so they cannot leak through this endpoint or into the renderer.
// ---------------------------------------------------------------------------

// Short, actionable wording for the common connection failures. The full error
// goes to the backend log; the response keeps the operator out of a stack trace.
const DB_ERROR_HINTS = {
  ECONNREFUSED: 'The database server refused the connection. Check that the MySQL service runs and that the port is right.',
  ETIMEDOUT: 'The database server did not answer in time.',
  PROTOCOL_CONNECTION_LOST: 'The database server closed the connection.',
  ER_ACCESS_DENIED_ERROR: 'The database rejected the user name or password in the configuration file.',
  ER_BAD_DB_ERROR: 'The configured database does not exist on the server.',
  ENOTFOUND: 'The database host name could not be resolved.',
  EHOSTUNREACH: 'The database host cannot be reached from this computer.',
};

function describeDbError(err) {
  const code = String(err?.code || '');
  if (DB_ERROR_HINTS[code]) return DB_ERROR_HINTS[code];
  return `Database error${code ? ` (${code})` : ''}. See the backend log for details.`;
}

// The installed app reads its settings from the env file named by ENV_FILE (set
// on the HRIS-Backend service). A dev run has none, so the page says so instead
// of inventing a path.
function resolveEnvFile() {
  const raw = String(process.env.ENV_FILE || '').trim();
  if (!raw) return null;
  return path.resolve(raw);
}

// Marker written by installer/scripts/init-config.ps1 (TODO.md item 11).
function readConfigVersion(envFile) {
  if (!envFile) return { available: false, version: null, writtenAt: null, appVersion: null };
  const file = path.join(path.dirname(envFile), 'config-version.json');
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      available: true,
      file,
      version: Number.isFinite(Number(data.configVersion)) ? Number(data.configVersion) : null,
      writtenAt: data.writtenAt || null,
      appVersion: data.appVersion || null,
      lastRun: data.lastRun || null,
      addedKeys: Array.isArray(data.addedKeys) ? data.addedKeys : [],
      pendingKeys: Array.isArray(data.pendingKeys) ? data.pendingKeys : [],
    };
  } catch {
    return { available: false, file, version: null, writtenAt: null, appVersion: null };
  }
}

// `sc query` works without admin rights and only reports what Windows already
// knows; on a dev machine the service simply is not installed.
async function readServiceStatus() {
  if (process.platform !== 'win32') {
    return { name: SERVICE_NAME, status: 'unavailable', detail: 'Service status is only available on Windows.' };
  }
  try {
    const { stdout } = await execFileAsync('sc.exe', ['query', SERVICE_NAME], {
      windowsHide: true,
      timeout: 5000,
    });
    const state = /STATE\s*:\s*\d+\s+([A-Z_]+)/.exec(stdout || '');
    return { name: SERVICE_NAME, status: state ? state[1].toLowerCase() : 'unknown', detail: null };
  } catch (err) {
    // 1060 = the service does not exist.
    if (/1060/.test(`${err?.stdout || ''}${err?.stderr || ''}${err?.message || ''}`)) {
      return { name: SERVICE_NAME, status: 'not-installed', detail: null };
    }
    log.warn('service_status_unavailable', { error: String(err?.message || err) });
    return { name: SERVICE_NAME, status: 'unknown', detail: 'Windows did not report a state for the service.' };
  }
}

router.get('/configuration', async (_req, res, next) => {
  try {
    const envFile = resolveEnvFile();
    const configuration = readConfigVersion(envFile);
    const database = {
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
      name: process.env.DB_NAME || 'hris',
      user: process.env.DB_USER || 'root',
      connected: false,
      serverVersion: null,
      schema: { lastMigration: null },
      error: null,
    };

    try {
      const [rows] = await pool.query('SELECT VERSION() AS version, DATABASE() AS name');
      database.connected = true;
      database.serverVersion = rows[0]?.version || null;
      if (rows[0]?.name) database.name = rows[0].name;
      try {
        const [migrations] = await pool.query(
          'SELECT filename, applied_at FROM schema_migrations ORDER BY applied_at DESC, filename DESC LIMIT 1'
        );
        database.schema.lastMigration = migrations.length
          ? { filename: migrations[0].filename, appliedAt: migrations[0].applied_at }
          : null;
      } catch {
        // No ledger yet: the build has not migrated this database.
      }
    } catch (err) {
      log.error('configuration_db_check_failed', { error: err?.code || err?.message || String(err) });
      database.error = describeDbError(err);
    }

    const version = process.env.APP_VERSION || null;
    return res.json({
      application: {
        version,
        environment: process.env.NODE_ENV || 'development',
        startedAt: new Date(Date.now() - Math.round(process.uptime() * 1000)).toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
      },
      backend: {
        port: process.env.PORT ? Number(process.env.PORT) : null,
        envFile,
      },
      database,
      configuration: {
        ...configuration,
        // A stale service and a stale .env are different problems; say which.
        appVersionMatches:
          Boolean(version && configuration.appVersion)
            ? version === configuration.appVersion
            : null,
      },
      service: await readServiceStatus(),
    });
  } catch (err) {
    return next(err);
  }
});

// "Test database connection": a real round trip with the credentials this
// process is using, so a wrong password in .env shows up before the next
// restart. Only the latency and the server version come back.
router.post('/configuration/test-database', async (_req, res, next) => {
  const startedAt = Date.now();
  try {
    const [rows] = await pool.query('SELECT VERSION() AS version, DATABASE() AS name');
    return res.json({
      ok: true,
      latencyMs: Date.now() - startedAt,
      serverVersion: rows[0]?.version || null,
      database: rows[0]?.name || null,
    });
  } catch (err) {
    log.error('configuration_db_test_failed', { error: err?.code || err?.message || String(err) });
    return res.status(503).json({
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: describeDbError(err),
    });
  }
});

module.exports = router;