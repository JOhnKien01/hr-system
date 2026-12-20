const express = require('express');
const crypto = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const { requireSession } = require('../middleware/auth');
const { requirePasscodeForDestructiveAction } = require('../middleware/requirePasscode');
const { passcodeRateLimitMessage } = require('../utils/passcodeLockout');
const backupService = require('../utils/backupService');
const driveService = require('../utils/driveService');
const backupSchedule = require('../utils/backupScheduleJob');

const router = express.Router();

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  return next();
}

router.use(requireSession, requireAdmin);

// Restore, delete, export, import and cloud retrieve/delete re-verify the
// user's Application Lock (Security Passcode) server-side. The confirmation
// dialog's verify call is only feedback — this guard is the trust boundary.
// Per-user bucket: the office LAN shares one IP, and wrong attempts must hit
// the shared passcode lockout instead of throttling other admins.
const backupPasscodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?.id ?? 'anonymous'),
  message: passcodeRateLimitMessage,
});
const requireBackupPasscode = [backupPasscodeLimiter, requirePasscodeForDestructiveAction];

// A backup file (.sql) is uploaded as raw bytes. Parsing happens after the
// admin guard above, so an unauthenticated request cannot make the server
// buffer a large body.
const rawBackupBody = express.raw({ type: 'application/octet-stream', limit: '512mb' });

// The browser encodes the file name header so a name with non-Latin-1
// characters does not make fetch throw.
function decodeHeaderValue(value) {
  const raw = String(value || '');
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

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

// ── Local backups ──────────────────────────────────────────────────────────
router.get('/', async (_req, res, next) => {
  try {
    return res.json({ backups: backupService.listBackups() });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res) => {
  // Cancel the running mysqldump when the browser stops the request.
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on('aborted', onClose);
  res.on('close', onClose);
  try {
    const manifest = await backupService.createBackup({ signal: controller.signal });
    return res.status(201).json({ backup: manifest });
  } catch (err) {
    if (err?.code === 'backup_cancelled' || controller.signal.aborted) {
      if (!res.writableEnded) return res.status(499).json({ error: 'Backup cancelled.', code: 'backup_cancelled' });
      return undefined;
    }
    return res.status(500).json({ error: err.message || 'Backup failed.' });
  } finally {
    req.off('aborted', onClose);
    res.off('close', onClose);
  }
});

router.delete('/:id', ...requireBackupPasscode, async (req, res, next) => {
  try {
    backupService.deleteBackup(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Delete failed.' });
  }
});

router.post('/bulk-delete', ...requireBackupPasscode, async (req, res, next) => {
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

// Save a local backup as a plain MySQL dump file (.sql). No File key is used.
router.post('/:id/export', ...requireBackupPasscode, async (req, res) => {
  try {
    const buffer = backupService.exportBackupSql(req.params.id);
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${req.params.id}.sql"`);
    res.setHeader('Content-Length', buffer.length);
    return res.send(buffer);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not create the backup file.' });
  }
});

// Import a plain .sql backup as a new local backup. The administrator then
// restores it with the normal restore action, so the existing confirmation and
// safety backup still apply.
// The raw upload cannot carry JSON, so the passcode arrives in the
// `X-Security-Passcode` header. The guard runs before the raw parser.
router.post('/import', ...requireBackupPasscode, rawBackupBody, async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: 'Choose a .sql backup file to import.' });
    }
    const originalName = decodeHeaderValue(req.headers['x-backup-filename']);
    const manifest = backupService.importBackupSql(req.body, originalName);
    return res.status(201).json({ backup: manifest });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not import the backup file.' });
  }
});

router.post('/:id/restore', ...requireBackupPasscode, async (req, res, next) => {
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

// ── Automatic daily backup settings ────────────────────────────────────────
router.get('/schedule', async (_req, res) => {
  try {
    const [settings, lastRun] = await Promise.all([
      backupSchedule.loadBackupSchedule(),
      backupSchedule.loadLastRun().catch(() => null),
    ]);
    return res.json({ settings, lastRun });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Could not load automatic backup settings.' });
  }
});

router.put('/schedule', async (req, res) => {
  let settings;
  try {
    settings = backupSchedule.normalizeScheduleSettings(req.body || {});
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Invalid automatic backup settings.' });
  }
  try {
    const saved = await backupSchedule.saveBackupSchedule(settings);
    const lastRun = await backupSchedule.loadLastRun().catch(() => null);
    return res.json({ settings: saved, lastRun });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Could not save automatic backup settings.' });
  }
});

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

// Cloud uploads are plain MySQL dump files (.sql) shared with Google Drive.
router.post('/cloud/upload', async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Backup id is required.' });
    let uploaded;
    try {
      uploaded = await backupService.uploadBackupToCloud(id);
    } catch (err) {
      if (!err?.code && /Backup file not found|Invalid backup id|checksum/i.test(err?.message || '')) {
        return res.status(400).json({ error: err.message });
      }
      throw err;
    }
    return res.status(201).json({ file: uploaded });
  } catch (err) {
    return sendDriveError(res, err, 'Cloud upload failed.');
  }
});

router.post('/cloud/bulk-delete', ...requireBackupPasscode, async (req, res, next) => {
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

router.post('/cloud/bulk-retrieve', ...requireBackupPasscode, async (req, res, next) => {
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

router.delete('/cloud/:fileId', ...requireBackupPasscode, async (req, res, next) => {
  try {
    await driveService.deleteCloudBackup(req.params.fileId);
    return res.json({ ok: true });
  } catch (err) {
    return sendDriveError(res, err, 'Cloud delete failed.');
  }
});

router.post('/cloud/:fileId/retrieve', ...requireBackupPasscode, async (req, res, next) => {
  try {
    const backup = await backupService.retrieveCloudBackup(req.params.fileId);
    return res.status(201).json({ backup });
  } catch (err) {
    return sendDriveError(res, err, 'Retrieve failed.');
  }
});

module.exports = router;