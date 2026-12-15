const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { OAuth2Client } = require('google-auth-library');

// Runtime state is dot-named so nodemon's default watcher (which ignores
// dotfiles) never restarts the API while the OAuth callback is in flight.
const TOKEN_FILE = path.join(__dirname, '..', 'storage', '.drive-token.json');
const LEGACY_TOKEN_FILE = path.join(__dirname, '..', 'storage', 'drive-token.json');
const DISCONNECT_FLAG = path.join(__dirname, '..', 'storage', '.drive-disconnected.flag');
const LEGACY_DISCONNECT_FLAG = path.join(__dirname, '..', 'storage', 'drive-disconnected.flag');
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

function getGoogleConfig() {
  return {
    clientId: String(process.env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  };
}

function isConfigured() {
  const { clientId, clientSecret } = getGoogleConfig();
  return Boolean(clientId && clientSecret);
}

function loadRefreshToken() {
  // A disconnect marker overrides even an env-provided token so the user can
  // switch accounts without editing env files.
  try {
    if (fs.existsSync(DISCONNECT_FLAG) || fs.existsSync(LEGACY_DISCONNECT_FLAG)) return null;
  } catch {}
  const fromEnv = String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  // New dot-named file first, then the pre-2026-12 name so a live connection
  // survives the move.
  for (const file of [TOKEN_FILE, LEGACY_TOKEN_FILE]) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (typeof parsed.refreshToken === 'string') return parsed.refreshToken;
    } catch {
      /* not there / not valid — try the next candidate */
    }
  }
  return null;
}

function saveRefreshToken(refreshToken) {
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ refreshToken, savedAt: new Date().toISOString() }, null, 2));
  try { if (fs.existsSync(LEGACY_TOKEN_FILE)) fs.unlinkSync(LEGACY_TOKEN_FILE); } catch {}
}

function getOAuthClient(redirectUri) {
  const { clientId, clientSecret } = getGoogleConfig();
  return new OAuth2Client(clientId, clientSecret, redirectUri);
}

function buildAuthUrl(redirectUri, state) {
  const client = getOAuthClient(redirectUri);
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state,
  });
}

async function exchangeCode(code, redirectUri) {
  const client = getOAuthClient(redirectUri);
  const { tokens } = await client.getToken(code);
  // Clear any prior disconnect marker so the new account takes effect.
  try {
    for (const flag of [DISCONNECT_FLAG, LEGACY_DISCONNECT_FLAG]) {
      if (fs.existsSync(flag)) fs.unlinkSync(flag);
    }
  } catch {}
  if (tokens.refresh_token) saveRefreshToken(tokens.refresh_token);
  return tokens;
}

// Google answers `invalid_grant` when a stored refresh token has expired or was
// revoked (a consent screen left in "Testing" mode expires refresh tokens after
// 7 days, a changed password or a removed grant does the same). The token can
// never work again, so it is dropped and the operator is asked to reconnect —
// forwarding the raw string left the page showing only "invalid_grant".
function isInvalidGrant(err) {
  const candidates = [
    err && err.message,
    err && err.code,
    err && err.response && err.response.data && err.response.data.error,
    err && err.response && err.response.data && err.response.data.error_description,
  ];
  return candidates.some((value) => typeof value === 'string' && /invalid_grant/i.test(value));
}

function clearStoredToken() {
  try {
    for (const file of [TOKEN_FILE, LEGACY_TOKEN_FILE]) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    fs.mkdirSync(path.dirname(DISCONNECT_FLAG), { recursive: true });
    fs.writeFileSync(DISCONNECT_FLAG, new Date().toISOString());
  } catch {}
}

function reconnectRequiredError() {
  const err = new Error('Google Drive access expired or was revoked. Connect Google Drive again.');
  err.code = 'google_reconnect_required';
  err.status = 409;
  return err;
}

async function getAccessToken() {
  const refreshToken = loadRefreshToken();
  if (!refreshToken) throw new Error('Google Drive is not connected.');
  const { clientId, clientSecret } = getGoogleConfig();
  const client = new OAuth2Client(clientId, clientSecret);
  client.setCredentials({ refresh_token: refreshToken });
  let token;
  try {
    ({ token } = await client.getAccessToken());
  } catch (err) {
    if (isInvalidGrant(err)) {
      clearStoredToken();
      throw reconnectRequiredError();
    }
    throw err;
  }
  if (!token) throw new Error('Could not obtain Google Drive access token.');
  return token;
}

// A Drive call that answers 401 means the access token was refused (revoked
// grant), which is the same situation as invalid_grant on refresh.
function ensureAuthorized(res) {
  if (res.status === 401) {
    clearStoredToken();
    throw reconnectRequiredError();
  }
}

async function ensureFolder() {
  const token = await getAccessToken();
  const name = 'HRIS Backups';
  const q = `name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  ensureAuthorized(res);
  const data = await res.json();
  if (Array.isArray(data.files) && data.files.length) return data.files[0].id;
  // create
  const createRes = await fetch(`${DRIVE_API}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }),
  });
  const created = await createRes.json();
  if (!created.id) throw new Error('Could not create Drive folder.');
  return created.id;
}

async function uploadBackupBuffer(fileBuffer, fileName, description = '', options = {}) {
  const token = await getAccessToken();
  const folderId = await ensureFolder();
  const metadata = { name: fileName, parents: [folderId] };
  const cleanDescription = String(description || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
  if (cleanDescription) metadata.description = cleanDescription;
  if (options && options.auto) metadata.appProperties = { hrisAutoBackup: 'true' };
  const boundary = `boundary_${crypto.randomBytes(8).toString('hex')}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`),
    fileBuffer,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await fetch(`${UPLOAD_API}?uploadType=multipart`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  ensureAuthorized(res);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Drive upload failed.');
  return data;
}

async function uploadBackup(filePath, fileName) {
  return uploadBackupBuffer(fs.readFileSync(filePath), fileName);
}

async function listCloudBackups() {
  const token = await getAccessToken();
  const folderId = await ensureFolder();
  const q = `'${folderId}' in parents and trashed=false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,size,createdTime,md5Checksum,description,appProperties)&orderBy=createdTime desc`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  ensureAuthorized(res);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Drive list failed.');
  return Array.isArray(data.files) ? data.files : [];
}

async function deleteCloudBackup(fileId) {
  const token = await getAccessToken();
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  ensureAuthorized(res);
  if (!res.ok && res.status !== 204) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error?.message || 'Drive delete failed.');
  }
  return true;
}

async function downloadCloudBackup(fileId) {
  const token = await getAccessToken();
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  ensureAuthorized(res);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error?.message || 'Drive download failed.');
  }
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function disconnect() {
  const token = loadRefreshToken();
  // Best-effort revoke with Google so the grant is invalidated server-side.
  if (token) {
    try {
      const { clientId, clientSecret } = getGoogleConfig();
      const client = new OAuth2Client(clientId, clientSecret);
      client.setCredentials({ refresh_token: token });
      await client.revokeToken(token);
    } catch {
      /* ignore revoke failures; local disconnect still proceeds */
    }
  }
  try {
    for (const file of [TOKEN_FILE, LEGACY_TOKEN_FILE]) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  } catch {}
  fs.mkdirSync(path.dirname(DISCONNECT_FLAG), { recursive: true });
  fs.writeFileSync(DISCONNECT_FLAG, new Date().toISOString());
  return true;
}

function isConnected() {
  return Boolean(loadRefreshToken());
}

module.exports = {
  isConfigured,
  isConnected,
  disconnect,
  loadRefreshToken,
  saveRefreshToken,
  buildAuthUrl,
  exchangeCode,
  getAccessToken,
  ensureFolder,
  uploadBackup,
  uploadBackupBuffer,
  listCloudBackups,
  deleteCloudBackup,
  downloadCloudBackup,
};