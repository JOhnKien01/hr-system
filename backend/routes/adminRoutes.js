const express = require('express');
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

const router = express.Router();
const log = createLogger('admin');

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
    return res.json({ ok: true, userId, role: newRole });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;