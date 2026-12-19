const crypto = require('node:crypto');
const os = require('node:os');
const { OAuth2Client } = require('google-auth-library');

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SCOPES = ['openid', 'email', 'profile'];
const STATE_TTL_MS = 10 * 60 * 1000;

function getGoogleConfig() {
  const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

function getConfiguredHost(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw.includes('://') ? raw : `http://${raw}`);
    return parsed.hostname.replace(/^\[|\]$/g, '');
  } catch {
    return '';
  }
}

function getDerivedRedirectUris(interfaces = os.networkInterfaces()) {
  // Packaged/desktop builds and older installs may not list every loopback
  // variant that the frontend actually sends (e.g. 127.0.0.1 vs localhost).
  // Derive the standard loopback redirect URIs from the configured port so a
  // redirect is not rejected just because the installed .env is stale. Google
  // Console registration is still required for the chosen host.
  // Packaged builds serve the frontend from the backend origin (PORT), while
  // dev builds use the Vite dev server (APP_FRONTEND_PORT). Derive redirect
  // URIs for BOTH ports so an installed app whose .env still says 5173 (or a
  // dev machine) is not rejected with "Invalid Google redirect URI".
  const ports = new Set();
  const frontendPort = String(process.env.APP_FRONTEND_PORT || '').trim();
  const backendPort = String(process.env.PORT || process.env.BACKEND_PORT || '').trim();
  if (frontendPort) ports.add(frontendPort);
  if (backendPort) ports.add(backendPort);
  if (!ports.size) ports.add('5000');
  const hosts = new Set(['localhost', '127.0.0.1']);
  // A client PC opens the server through a LAN/hotspot address, so its window
  // origin is one of this machine's IPv4 addresses (or a configured LAN host).
  // Every local address is accepted; the desktop auth window then relays the
  // callback to the server origin.
  for (const value of [process.env.APP_BASE_URL, process.env.APP_LAN_ADDRESS]) {
    const host = getConfiguredHost(value);
    if (host) hosts.add(host);
  }
  for (const entries of Object.values(interfaces || {})) {
    for (const entry of entries || []) {
      const family = entry && entry.family;
      if ((family !== 'IPv4' && family !== 4) || !entry.address || entry.internal) continue;
      if (/^169\.254\./.test(entry.address)) continue;
      hosts.add(entry.address);
    }
  }
  const paths = ['/api/auth/google/callback', '/auth/google/callback', '/api/backups/cloud/callback'];
  const uris = [];
  for (const host of hosts) {
    for (const port of ports) {
      for (const p of paths) {
        uris.push(`http://${host}:${port}${p}`);
      }
    }
  }
  return uris;
}

function getAllowedRedirectUris() {
  const configured = String(process.env.GOOGLE_REDIRECT_URIS || process.env.GOOGLE_REDIRECT_URI || '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const merged = new Set(configured);
  for (const uri of getDerivedRedirectUris()) merged.add(uri);
  return Array.from(merged);
}

function isAllowedRedirectUri(uri) {
  if (typeof uri !== 'string' || !uri) return false;
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  } catch {
    return false;
  }
  const allowed = getAllowedRedirectUris();
  if (!allowed.length) return false;
  return allowed.includes(uri);
}

// Google's web OAuth client only accepts HTTPS or localhost redirect URIs, not
// raw LAN IPs. The desktop auth window relays loopback callbacks to the server
// origin (desktop/main.js auth:google-open), so a LAN address is swapped for
// the localhost equivalent already registered in Google Cloud Console.
function getGoogleRedirectUri(redirectUri) {
  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return redirectUri;
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname)) return redirectUri;
    if (/^127\./.test(parsed.hostname)) return redirectUri;
    const port = parsed.port ? `:${parsed.port}` : '';
    const loopback = `http://localhost${port}${parsed.pathname}${parsed.search}`;
    return isAllowedRedirectUri(loopback) ? loopback : redirectUri;
  } catch {
    return redirectUri;
  }
}

function createOAuthState(payload = {}) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const state = crypto.randomBytes(24).toString('hex');
  return {
    state,
    nonce,
    createdAt: Date.now(),
    expiresAt: Date.now() + STATE_TTL_MS,
    ...payload,
  };
}

function isValidStateRecord(record, state) {
  return Boolean(
    record &&
      record.state &&
      record.state === state &&
      Number(record.expiresAt) > Date.now()
  );
}

function buildGoogleAuthUrl({ redirectUri, state, nonce, prompt = 'select_account', loginHint } = {}) {
  const { clientId } = getGoogleConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'online',
    include_granted_scopes: 'true',
    state,
    nonce,
    prompt,
  });
  if (loginHint) params.set('login_hint', loginHint);
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function exchangeCodeForTokens({ code, redirectUri }) {
  const { clientId, clientSecret } = getGoogleConfig();
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error_description || data.error || 'Google token exchange failed.');
    err.code = data.error || 'token_exchange_failed';
    throw err;
  }
  return data;
}

async function verifyGoogleIdToken(idToken, nonce) {
  const { clientId } = getGoogleConfig();
  const client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: clientId,
  });
  const payload = ticket.getPayload() || {};
  const issuer = String(payload.iss || '');
  if (issuer !== 'accounts.google.com' && issuer !== 'https://accounts.google.com') {
    throw new Error('Invalid Google token issuer.');
  }
  if (nonce) {
    if (!payload.nonce) {
      // We always send a nonce; a token without one is unusual. Log it but
      // don't reject — the code-flow replay surface is small (audit #48).
      console.warn('google_id_token_missing_nonce', { sub: payload.sub });
    } else if (payload.nonce !== nonce) {
      throw new Error('Invalid Google login state.');
    }
  }
  if (!payload.sub) throw new Error('Google account identity is missing.');
  if (!payload.email) throw new Error('Google account email is missing.');
  return {
    sub: String(payload.sub),
    email: String(payload.email).trim().toLowerCase(),
    emailVerified: payload.email_verified === true || payload.email_verified === 'true',
    name: typeof payload.name === 'string' ? payload.name.trim() : '',
    givenName: typeof payload.given_name === 'string' ? payload.given_name.trim() : '',
    familyName: typeof payload.family_name === 'string' ? payload.family_name.trim() : '',
    picture: typeof payload.picture === 'string' ? payload.picture.trim() : '',
  };
}

module.exports = {
  GOOGLE_SCOPES,
  getGoogleConfig,
  getDerivedRedirectUris,
  getAllowedRedirectUris,
  isAllowedRedirectUri,
  getGoogleRedirectUri,
  createOAuthState,
  isValidStateRecord,
  buildGoogleAuthUrl,
  exchangeCodeForTokens,
  verifyGoogleIdToken,
};
