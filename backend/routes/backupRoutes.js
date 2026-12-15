const express = require('express');
const crypto = require('node:crypto');
const { requireSession } = require('../middleware/auth');
const backupService = require('../utils/backupService');
const driveService = require('../utils/driveService');
const { pool } = require('../config/db');

const router = express.Router();

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return next();
}

router.use(requireSession, requireAdmin);

const CLOUD_CALLBACK_PATH = '/api/backups/cloud/callback';
// The callback MUST run on the frontend origin (via the Vite /api proxy in dev)
// so the httpOnly session cookie — which is scoped to the frontend origin — is
// actually sent. A backend-origin (port 5000) callback loses the session and
// the user appears logged out.
const FRONTEND_BASE = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');
const DEFAULT_REDIRECT_URI = `${FRONTEND_BASE}${CLOUD_CALLBACK_PATH}`;

function getAllowedRedirectUri() {
  const configured = String(process.env.GOOGLE_REDIRECT_URIS || '').split(',').map((v) => v.trim()).filter(Boolean);
  // Prefer an exact frontend-origin match so the session cookie is available.
  if (configured.includes(DEFAULT_REDIRECT_URI)) return DEFAULT_REDIRECT_URI;
  // Otherwise accept any configured cloud-callback URI.
  const cloudUris = configured.filter((u) => u.endsWith(CLOUD_CALLBACK_PATH));
  if (cloudUris.length) return cloudUris[0];
  return DEFAULT_REDIRECT_URI;
}

// ── First-run restore prompt ───────────────────────────────────────────────
// A new installation has an empty personnel table, so the first administrator
// is offered a one-time choice: restore a backup now, or start fresh. The
// "Start fresh" choice is stored in app_state so the prompt does not return.
// After a restore the personnel table has rows, so `fresh` is already false.
const RESTORE_PROMPT_KEY = 'restore_prompt_dismissed';

router.get('/first-run', async (_req, res, next) => {
  try {
    const [[counts]] = await pool.query('SELECT COUNT(*) AS cnt FROM personnel');
    const fresh = Number(counts?.cnt || 0) === 0;
    let dismissed = false;
    if (fresh) {
      const [rows] = await pool.execute(
        'SELECT state_value FROM app_state WHERE state_key = ?',
        [RESTORE_PROMPT_KEY]
      );
      dismissed = rows[0]?.state_value === '1';
    }
    return res.json({ fresh, dismissed, showPrompt: fresh && !dismissed });
  } catch (err) {
    return next(err);
  }
});

router.post('/first-run/dismiss', async (_req, res, next) => {
  try {
    await pool.execute(
      "INSERT INTO app_state (state_key, state_value) VALUES (?, '1') ON DUPLICATE KEY UPDATE state_value = '1'",
      [RESTORE_PROMPT_KEY]
    );
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// ── Local backups ──────────────────────────────────────────────────────────
router.get('/', async (_req, res, next) => {
  try {
    return res.json({ backups: backupService.listBackups() });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (_req, res, next) => {
  try {
    const manifest = await backupService.createBackup();
    return res.status(201).json({ backup: manifest });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Backup failed.' });
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    backupService.deleteBackup(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Delete failed.' });
  }
});

router.post('/bulk-delete', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (ids.length === 0) return res.status(400).json({ error: 'No backup ids provided.' });
    const results = [];
    for (const id of ids) {
      try {
        backupService.deleteBackup(id);
        results.push({ id, ok: true });
      } catch (err) {
        results.push({ id, ok: false, error: err.message || 'Delete failed.' });
      }
    }
    return res.json({ ok: true, results });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Bulk delete failed.' });
  }
});

router.post('/:id/restore', async (req, res, next) => {
  try {
    const result = await backupService.restoreLocalBackup(req.params.id);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Restore failed.' });
  }
});

// A revoked or expired Google grant is not a server fault: it needs the Connect
// button, and the browser shows the message, so it is sent as 409 with a code
// the page can act on instead of a bare 500 carrying Google's "invalid_grant".
function sendDriveError(res, err, fallback) {
  const body = { error: err?.message || fallback };
  if (err?.code) body.code = err.code;
  if (err?.code === 'google_reconnect_required') return res.status(409).json(body);
  return res.status(500).json(body);
}

// ── Google Drive cloud backups ──────────────────────────────────────────────
router.get('/cloud/status', async (_req, res) => {
  return res.json({
    configured: driveService.isConfigured(),
    connected: driveService.isConnected(),
  });
});

router.get('/cloud/connect', async (req, res) => {
  if (!driveService.isConfigured()) {
    return res.status(400).json({ error: 'Google OAuth is not configured.' });
  }
  const redirectUri = getAllowedRedirectUri();
  const state = crypto.randomBytes(24).toString('hex');
  req.session = req.session || {};
  req.session.driveOAuthState = state;
  const url = driveService.buildAuthUrl(redirectUri, state);
  return res.json({ url, redirectUri });
});

router.post('/cloud/disconnect', async (_req, res, next) => {
  try {
    await driveService.disconnect();
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

router.get('/cloud/callback', async (req, res) => {
  const { code, state } = req.query;
  const expected = req.session?.driveOAuthState;
  if (!code || !state || !expected || state !== expected) {
    return res.status(400).send('Invalid OAuth state.');
  }
  try {
    const redirectUri = getAllowedRedirectUri();
    await driveService.exchangeCode(String(code), redirectUri);
    delete req.session.driveOAuthState;
    return res.redirect(`${FRONTEND_BASE}/settings/backup-recovery?drive=connected`);
  } catch (err) {
    return res.status(500).send(err.message || 'OAuth exchange failed.');
  }
});

router.get('/cloud', async (_req, res, next) => {
  try {
    const files = await driveService.listCloudBackups();
    return res.json({ backups: files });
  } catch (err) {
    return sendDriveError(res, err, 'Could not list cloud backups.');
  }
});

router.post('/cloud/upload', async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Backup id is required.' });
    const { filePath } = backupService.getBackupFilePath(id);
    const fileName = `${id}.sql.gz.enc`;
    const uploaded = await driveService.uploadBackup(filePath, fileName);
    return res.status(201).json({ file: uploaded });
  } catch (err) {
    return sendDriveError(res, err, 'Cloud upload failed.');
  }
});

router.post('/cloud/bulk-delete', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (ids.length === 0) return res.status(400).json({ error: 'No cloud backup ids provided.' });
    const results = [];
    for (const id of ids) {
      try {
        await driveService.deleteCloudBackup(id);
        results.push({ id, ok: true });
      } catch (err) {
        results.push({ id, ok: false, error: err.message || 'Delete failed.' });
      }
    }
    return res.json({ ok: true, results });
  } catch (err) {
    return sendDriveError(res, err, 'Bulk cloud delete failed.');
  }
});

router.post('/cloud/bulk-retrieve', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (ids.length === 0) return res.status(400).json({ error: 'No cloud backup ids provided.' });
    const results = [];
    for (const id of ids) {
      try {
        const backup = await backupService.retrieveCloudBackup(id);
        results.push({ id, ok: true, backup });
      } catch (err) {
        results.push({ id, ok: false, error: err.message || 'Retrieve failed.' });
      }
    }
    return res.json({ ok: true, results });
  } catch (err) {
    return sendDriveError(res, err, 'Bulk cloud retrieve failed.');
  }
});

router.delete('/cloud/:fileId', async (req, res, next) => {
  try {
    await driveService.deleteCloudBackup(req.params.fileId);
    return res.json({ ok: true });
  } catch (err) {
    return sendDriveError(res, err, 'Cloud delete failed.');
  }
});

router.post('/cloud/:fileId/retrieve', async (req, res, next) => {
  try {
    const backup = await backupService.retrieveCloudBackup(req.params.fileId);
    return res.status(201).json({ backup });
  } catch (err) {
    return sendDriveError(res, err, 'Retrieve failed.');
  }
});

module.exports = router;