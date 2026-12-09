const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { OAuth2Client } = require('google-auth-library');

<<<<<<< HEAD
const TOKEN_FILE = path.join(__dirname, '..', 'storage', 'drive-token.json');
=======
// Runtime state is dot-named so nodemon's default watcher (which ignores
// dotfiles) never restarts the API while the OAuth callback is in flight.
const TOKEN_FILE = path.join(__dirname, '..', 'storage', '.drive-token.json');
const LEGACY_TOKEN_FILE = path.join(__dirname, '..', 'storage', 'drive-token.json');
const DISCONNECT_FLAG = path.join(__dirname, '..', 'storage', '.drive-disconnected.flag');
const LEGACY_DISCONNECT_FLAG = path.join(__dirname, '..', 'storage', 'drive-disconnected.flag');
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
  const fromEnv = String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const raw = fs.readFileSync(TOKEN_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null;
  } catch {
    return null;
  }
=======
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
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
}

function saveRefreshToken(refreshToken) {
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ refreshToken, savedAt: new Date().toISOString() }, null, 2));
<<<<<<< HEAD
=======
  try { if (fs.existsSync(LEGACY_TOKEN_FILE)) fs.unlinkSync(LEGACY_TOKEN_FILE); } catch {}
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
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
<<<<<<< HEAD
=======
  // Clear any prior disconnect marker so the new account takes effect.
  try {
    for (const flag of [DISCONNECT_FLAG, LEGACY_DISCONNECT_FLAG]) {
      if (fs.existsSync(flag)) fs.unlinkSync(flag);
    }
  } catch {}
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  if (tokens.refresh_token) saveRefreshToken(tokens.refresh_token);
  return tokens;
}

async function getAccessToken() {
  const refreshToken = loadRefreshToken();
  if (!refreshToken) throw new Error('Google Drive is not connected.');
  const { clientId, clientSecret } = getGoogleConfig();
  const client = new OAuth2Client(clientId, clientSecret);
  client.setCredentials({ refresh_token: refreshToken });
  const { token } = await client.getAccessToken();
  if (!token) throw new Error('Could not obtain Google Drive access token.');
  return token;
}

async function ensureFolder() {
  const token = await getAccessToken();
  const name = 'HRIS Backups';
  const q = `name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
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

async function uploadBackup(filePath, fileName) {
  const token = await getAccessToken();
  const folderId = await ensureFolder();
  const fileBuffer = fs.readFileSync(filePath);
  const metadata = { name: fileName, parents: [folderId] };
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
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Drive upload failed.');
  return data;
}

async function listCloudBackups() {
  const token = await getAccessToken();
  const folderId = await ensureFolder();
  const q = `'${folderId}' in parents and trashed=false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,size,createdTime,md5Checksum)&orderBy=createdTime desc`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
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
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error?.message || 'Drive download failed.');
  }
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

<<<<<<< HEAD
=======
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

>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
function isConnected() {
  return Boolean(loadRefreshToken());
}

module.exports = {
  isConfigured,
  isConnected,
<<<<<<< HEAD
=======
  disconnect,
>>>>>>> 02f9d6124edff08b165908d019bffe037226efcb
  loadRefreshToken,
  saveRefreshToken,
  buildAuthUrl,
  exchangeCode,
  getAccessToken,
  ensureFolder,
  uploadBackup,
  listCloudBackups,
  deleteCloudBackup,
  downloadCloudBackup,
};