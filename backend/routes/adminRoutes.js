const express = require('express');
const { pool } = require('../config/db');
const { createLogger } = require('../utils/logger');
const { requireSession } = require('../middleware/auth');
const { destroyUserSessions } = require('../utils/sessionStore');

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
      `SELECT u.id, u.email, u.name, u.first_name, u.last_name, u.role, u.status, u.email_verified, u.picture, u.created_at, u.updated_at,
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

router.delete('/users/:id', async (req, res, next) => {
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

module.exports = router;