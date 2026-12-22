const { app, BrowserWindow, WebContentsView, dialog, ipcMain, Menu, screen, session, shell } = require('electron');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const os = require('node:os');
const dgram = require('node:dgram');
const { pathToFileURL } = require('node:url');
const { classifyServerPath, isTailscaleHost } = require('./connectionPath');

// Windows/Electron can render a white cursor (losing its dark outline) over
// GPU-composited surfaces, making it blend into light UI. Disable Direct
// Composition so the native cursor outline is preserved.
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('disable-direct-composition');
}

const PROTOCOL_SCHEME = 'hris';

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

// Pending deep-link (hris://...) received before the main window is ready.
let pendingProtocolUrl = null;
const argvProtocolUrl = (process.argv || []).find((a) => typeof a === 'string' && a.startsWith(`${PROTOCOL_SCHEME}://`));
if (argvProtocolUrl) pendingProtocolUrl = argvProtocolUrl;

// When a second instance is launched (e.g. by clicking an hris:// link while
// the app is already running), forward the URL to this instance instead of
// starting a duplicate.
app.on('second-instance', (_event, argv) => {
  const url = (argv || []).find((a) => typeof a === 'string' && a.startsWith(`${PROTOCOL_SCHEME}://`));
  if (url) handleProtocolUrl(url);
  else if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    try { mainWindow.focus(); } catch {}
  }
});

// macOS: protocol URLs arrive via open-url.
app.on('open-url', (event, url) => {
  event.preventDefault();
  handleProtocolUrl(url);
});

function handleProtocolUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith(`${PROTOCOL_SCHEME}://`)) return;
  try {
    const u = new URL(rawUrl);
    const targetPath = `${u.pathname || '/'}${u.search || ''}`;
    const base = resolvedServerUrl || (isClientMode ? null : (isDev ? FRONTEND_DEV_URL : `http://${BACKEND_HOST}:${BACKEND_PORT}`));
    if (!base) {
      pendingProtocolUrl = rawUrl;
      return;
    }
    const full = `${base}${targetPath.startsWith('/') ? targetPath : '/' + targetPath}`;
    const navigate = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      mainWindow.loadURL(full).catch(() => {});
      if (mainWindow.isMinimized()) mainWindow.restore();
      try { mainWindow.focus(); } catch {}
      return true;
    };
    if (navigate()) pendingProtocolUrl = null;
    else pendingProtocolUrl = rawUrl;
  } catch {}
}

const isDev = !app.isPackaged;
const PROGRAM_DATA_HRIS = path.join(process.env.ProgramData || 'C:\\ProgramData', 'HRIS');
const INSTALLED_ENV_FILE = path.join(PROGRAM_DATA_HRIS, 'config', '.env');

// Best-effort update log in ProgramData\HRIS\Logs (server) or
// ProgramData\HRIS Client\Logs (client) so a failed update leaves a readable
// trail. The download/install runs as the desktop user; a write can still fail
// on a locked-down machine, so never let logging break the update.
function logUpdate(message) {
  try {
    fs.mkdirSync(UPDATE_LOG_DIR, { recursive: true });
    fs.appendFileSync(UPDATE_LOG_FILE, `[${new Date().toISOString()}] [v${app.getVersion()}] ${message}\r\n`);
  } catch {}
}
function readInstalledEnvValue(key) {
  try {
    if (!fs.existsSync(INSTALLED_ENV_FILE)) return '';
    for (const line of fs.readFileSync(INSTALLED_ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (m && m[1] === key) return m[2].trim().replace(/^"|"$/g, '');
    }
  } catch {}
  return '';
}

// Client mode: when HRIS_SERVER_URL is set, this Electron instance does NOT
// spawn a backend. Instead it acts as a thin client that connects to a remote
// HRIS server (e.g. the admin desktop over a hotspot). Set via env var or a
// launcher .bat:  set HRIS_SERVER_URL=http://192.168.43.100:5000
function loadClientConfig() {
  try {
    const p = path.join(app.getPath('userData'), 'client.json');
    if (!fs.existsSync(p)) return {};
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
function saveClientConfig(cfg) {
  try {
    const p = path.join(app.getPath('userData'), 'client.json');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(cfg || {}, null, 2));
  } catch {
    // best-effort
  }
}
// Accept "192.168.137.1:5000" as well as a full URL; clients only use HTTP(S).
function normalizeServerUrl(raw) {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
  try {
    const parsed = new URL(withScheme);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? withScheme : '';
  } catch {
    return '';
  }
}
function backendEntryExists() {
  try {
    return getBackendEntryCandidates().some((c) => {
      try { return fs.existsSync(c); } catch { return false; }
    });
  } catch {
    return false;
  }
}

const CLIENT_SERVER_URL = normalizeServerUrl(process.env.HRIS_SERVER_URL || '');
const CLIENT_CONFIG = loadClientConfig();
const CLIENT_CONFIG_SERVER_URL = normalizeServerUrl(CLIENT_CONFIG && CLIENT_CONFIG.serverUrl);
const isClientBuild = process.env.HRIS_CLIENT === '1' || (!isDev && !backendEntryExists());
let resolvedServerUrl = (CLIENT_SERVER_URL || CLIENT_CONFIG_SERVER_URL) || null;
const isClientMode = isClientBuild || Boolean(CLIENT_SERVER_URL) || Boolean(CLIENT_CONFIG_SERVER_URL);
// How the current server address was obtained, shown in Settings > About so an
// operator can see whether the client is on Tailscale or the LAN/hotspot.
let connectionMethod = CLIENT_SERVER_URL ? 'env' : CLIENT_CONFIG_SERVER_URL ? 'saved' : null;
const CONNECTION_METHOD_LABELS = {
  env: 'set on this PC',
  saved: 'saved address',
  lan: 'LAN discovery',
  tailscale: 'Tailscale discovery',
  manual: 'entered by hand',
};
function connectionMethodLabel(method) {
  return CONNECTION_METHOD_LABELS[method] || 'unknown';
}
// Resolved server URL in client mode (env var or auto-discovered). Exposed to
// the renderer via the sync IPC 'hris:getServerUrl'.

// Server and client share one code base. Each app uses its own ProgramData
// folder, update log, download folder and installer asset name so an update
// can never download or install the other app's setup.
const CLIENT_PROGRAM_DATA_DIR = path.join(process.env.ProgramData || 'C:\\ProgramData', 'HRIS Client');
const UPDATE_LOG_DIR = path.join(isClientMode ? CLIENT_PROGRAM_DATA_DIR : PROGRAM_DATA_HRIS, 'Logs');
const UPDATE_LOG_FILE = path.join(UPDATE_LOG_DIR, 'update.log');
const UPDATE_SETUP_LOG_FILE = path.join(UPDATE_LOG_DIR, 'update-setup.log');
const INSTALLER_ASSET_RE = isClientMode
  ? /^DOTr-HRIS-Client-Setup-.*\.exe$/i
  : /^DOTr-HRIS-Setup-Server-.*\.exe$/i;

// UDP auto-discovery so a client Electron app can find the admin server on the
// hotspot/LAN without a hardcoded IP. Admin broadcasts its URL; clients listen.
const DISCOVERY_PORT = 41234;
const DISCOVERY_INTERVAL_MS = 2000;
const DISCOVERY_TIMEOUT_MS = 8000;

// Every non-internal IPv4 interface, with its subnet broadcast address. With a
// hotspot or Wi-Fi adapter next to the office LAN, one broadcast socket for the
// first address is not enough: the client may sit on the hotspot subnet.
function getLocalIPv4Entries() {
  const nets = os.networkInterfaces();
  const entries = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family !== 'IPv4' || net.internal || !net.address) continue;
      let broadcast = '255.255.255.255';
      try {
        const ip = String(net.address).split('.').map(Number);
        const mask = String(net.netmask || '').split('.').map(Number);
        if (ip.length === 4 && mask.length === 4 && ip.every(Number.isFinite) && mask.every(Number.isFinite)) {
          broadcast = ip.map((part, i) => (part | (~mask[i] & 255)) & 255).join('.');
        }
      } catch {}
      entries.push({ name, address: net.address, netmask: net.netmask, broadcast });
    }
  }
  return entries;
}

const MIN_WINDOW_WIDTH = 1024;
const MIN_WINDOW_HEIGHT = 700;
const INITIAL_WINDOW_RATIO = 0.85;

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;

const BACKEND_PORT = Number(process.env.BACKEND_PORT || process.env.PORT || (!isDev ? readInstalledEnvValue('PORT') : '') || 5000);
const BACKEND_HOST = '127.0.0.1';
const BACKEND_HEALTH_PATH = '/api/health';
const FRONTEND_DEV_URL = 'http://localhost:5173';
const BACKEND_READY_TIMEOUT_MS = 60000;
const BACKEND_POLL_MS = 500;
const BACKEND_SERVICE_WAIT_MS = 30000;
const STARTUP_MAX_ATTEMPTS = 3;
const STARTUP_RETRY_DELAY_MS = 2000;
const FRONTEND_READY_TIMEOUT_MS = 60000;
// A client only loads a page from the server PC over the LAN, so give up early
// and retry instead of leaving the splash on screen for a whole minute.
const CLIENT_LOAD_TIMEOUT_MS = 25000;
const READY_FALLBACK_MS = 6000;
const SPLASH_FADE_MS = 220;

let splashWindow = null;
let mainWindow = null;
let backendProcess = null;
let backendStartedByApp = false;
let startupInProgress = false;
let appQuitting = false;
let isShuttingDown = false;
let startupCancelled = false;
let lastSplashStatus = null;
let splashReady = false;
let backendStopPromise = null;
let suppressSplashCloseQuit = false;
let closePromptOpen = false;
// Startup retries destroy the main window on purpose. Without this flag the
// 'closed' handler treats that as a user close and quits the whole app.
let destroyingMainWindow = false;

function getZoomStatePath() {
  return path.join(app.getPath('userData'), 'zoom.json');
}

function loadZoom() {
  try {
    const { zoom } = JSON.parse(fs.readFileSync(getZoomStatePath(), 'utf8'));
    return typeof zoom === 'number' && zoom >= MIN_ZOOM && zoom <= MAX_ZOOM ? zoom : null;
  } catch {
    return null;
  }
}

function saveZoom(zoom) {
  try {
    fs.writeFileSync(getZoomStatePath(), JSON.stringify({ zoom }));
  } catch {
    // best-effort
  }
}

function getWindowBounds() {
  const { workAreaSize, scaleFactor } = screen.getPrimaryDisplay();
  const workAreaWidth = workAreaSize.width / scaleFactor;
  const workAreaHeight = workAreaSize.height / scaleFactor;
  const width = Math.min(
    Math.max(MIN_WINDOW_WIDTH, Math.round(workAreaWidth * INITIAL_WINDOW_RATIO)),
    Math.max(MIN_WINDOW_WIDTH, workAreaWidth),
  );
  const height = Math.min(
    Math.max(MIN_WINDOW_HEIGHT, Math.round(workAreaHeight * INITIAL_WINDOW_RATIO)),
    Math.max(MIN_WINDOW_HEIGHT, workAreaHeight),
  );
  return { width, height };
}

function sendSplashStatus(payload) {
  lastSplashStatus = payload || {};
  if (isShuttingDown) return;
  if (!splashWindow || splashWindow.isDestroyed() || !splashReady) return;
  try {
    splashWindow.webContents.send('splash:status', lastSplashStatus);
  } catch {
    // ignore if renderer is gone
  }
}

function shouldAbortStartup() {
  return isShuttingDown || startupCancelled;
}

function destroyMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = null;
    return;
  }
  destroyingMainWindow = true;
  const win = mainWindow;
  mainWindow = null;
  try { win.destroy(); } catch { destroyingMainWindow = false; }
}

function logStartup(message) {
  try {
    fs.mkdirSync(UPDATE_LOG_DIR, { recursive: true });
    fs.appendFileSync(path.join(UPDATE_LOG_DIR, 'startup.log'), `[${new Date().toISOString()}] [v${app.getVersion()}] ${message}\r\n`);
  } catch {}
}

function requestAppShutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  startupCancelled = true;
  stopDiscoveryBroadcast();
  try { app.quit(); } catch {}
}

function confirmClose(win) {
  if (isShuttingDown) return true;
  if (closePromptOpen) return false;
  closePromptOpen = true;
  try {
    const parent = win && !win.isDestroyed() ? win : undefined;
    const choice = dialog.showMessageBoxSync(parent, {
      type: 'question',
      buttons: ['Close', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      title: 'Close application',
      message: 'Are you sure you want to close the application?',
      detail: 'Any in-progress startup will be canceled and the application will exit.',
    });
    return choice === 0;
  } catch {
    return true;
  } finally {
    closePromptOpen = false;
  }
}

function resolveAssetPath(...candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // ignore
    }
  }
  return null;
}

function getSplashAssetUrls() {
  const appPath = app.getAppPath();
  const resPath = process.resourcesPath || '';
  const wallpaper = resolveAssetPath(
    path.join(resPath, 'client-assets', 'assets', 'themes', 'dark', 'wallpaper.png'),
    path.join(resPath, 'client-assets', 'assets', 'themes', 'light', 'wallpaper.png'),
    path.join(appPath, 'frontend', 'public', 'assets', 'themes', 'dark', 'wallpaper.png'),
    path.join(appPath, 'frontend', 'public', 'assets', 'themes', 'light', 'wallpaper.png'),
    path.join(appPath, 'frontend', 'dist', 'assets', 'themes', 'dark', 'wallpaper.png'),
    path.join(appPath, 'frontend', 'dist', 'assets', 'themes', 'light', 'wallpaper.png'),
    path.join(resPath, 'frontend', 'public', 'assets', 'themes', 'dark', 'wallpaper.png'),
    path.join(resPath, 'frontend', 'public', 'assets', 'themes', 'light', 'wallpaper.png'),
    path.join(resPath, 'frontend', 'dist', 'assets', 'themes', 'dark', 'wallpaper.png'),
    path.join(resPath, 'frontend', 'dist', 'assets', 'themes', 'light', 'wallpaper.png'),
    path.join(appPath, 'frontend', 'public', 'wallpaper.png'),
    path.join(appPath, 'frontend', 'dist', 'wallpaper.png'),
    path.join(resPath, 'frontend', 'public', 'wallpaper.png'),
    path.join(resPath, 'frontend', 'dist', 'wallpaper.png'),
    path.join(__dirname, '..', 'frontend', 'public', 'wallpaper.png'),
    path.join(__dirname, '..', 'frontend', 'dist', 'wallpaper.png'),
  );
  const logo = resolveAssetPath(
    path.join(resPath, 'client-assets', 'Dotr_logo.png'),
    path.join(appPath, 'frontend', 'public', 'Dotr_logo.png'),
    path.join(appPath, 'frontend', 'dist', 'Dotr_logo.png'),
    path.join(appPath, 'frontend', 'src', 'assets', 'Dotr_logo.png'),
    path.join(resPath, 'frontend', 'public', 'Dotr_logo.png'),
    path.join(resPath, 'frontend', 'dist', 'Dotr_logo.png'),
    path.join(resPath, 'frontend', 'src', 'assets', 'Dotr_logo.png'),
    path.join(__dirname, '..', 'frontend', 'public', 'Dotr_logo.png'),
    path.join(__dirname, '..', 'frontend', 'dist', 'Dotr_logo.png'),
    path.join(__dirname, '..', 'frontend', 'src', 'assets', 'Dotr_logo.png'),
  );
  return {
    wallpaper: wallpaper ? pathToFileURL(wallpaper).href : '',
    logo: logo ? pathToFileURL(logo).href : '',
  };
}

function compareVersions(a, b) {
  const pa = String(a || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function getAppDisplayName() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8'));
    return pkg.description || pkg.productName || pkg.name || 'HR System';
  } catch {
    return 'DOTr Human Resource Information System';
  }
}

function createSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) return splashWindow;
  splashReady = false;
  splashWindow = new BrowserWindow({
    width: 720,
    height: 460,
    minWidth: 560,
    minHeight: 360,
    resizable: true,
    frame: false,
    transparent: false,
    show: false,
    center: true,
    backgroundColor: '#0b1220',
    icon: path.join(__dirname, 'assets', 'app-icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'splash', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const { wallpaper, logo } = getSplashAssetUrls();
  const params = new URLSearchParams({
    name: getAppDisplayName(),
  });
  if (wallpaper) params.set('bg', wallpaper);
  if (logo) params.set('logo', logo);

  splashWindow.once('ready-to-show', () => {
    if (!splashWindow || splashWindow.isDestroyed()) return;
    splashWindow.show();
  });
  splashWindow.webContents.on('did-finish-load', () => {
    splashReady = true;
    if (lastSplashStatus && splashWindow && !splashWindow.isDestroyed()) {
      try { splashWindow.webContents.send('splash:status', lastSplashStatus); } catch {}
    }
  });
  splashWindow.on('close', (e) => {
    if (suppressSplashCloseQuit || isShuttingDown) return;
    if (!confirmClose(splashWindow)) e.preventDefault();
  });

  splashWindow.on('closed', () => {
    splashWindow = null;
    splashReady = false;
    if (suppressSplashCloseQuit) return;
    // User confirmed close (including during startup): exit fully and clean up.
    if (!isShuttingDown) requestAppShutdown();
  });

  splashWindow.loadFile(path.join(__dirname, 'splash', 'index.html'), { search: params.toString() });
  return splashWindow;
}

function closeSplashWindow({ userInitiated = false } = {}) {
  if (!splashWindow || splashWindow.isDestroyed()) {
    splashWindow = null;
    splashReady = false;
    return;
  }
  const win = splashWindow;
  splashWindow = null;
  splashReady = false;
  suppressSplashCloseQuit = !userInitiated && !isShuttingDown;
  try {
    win.close();
  } finally {
    // Reset after close event processing tick.
    setTimeout(() => { suppressSplashCloseQuit = false; }, 0);
  }
}

function httpGetOk(url, timeoutMs = 2500) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      done(res.statusCode >= 200 && res.statusCode < 300);
    });
    req.on('timeout', () => {
      req.destroy();
      done(false);
    });
    req.on('error', () => done(false));
  });
}

async function isBackendReady() {
  return httpGetOk(`http://${BACKEND_HOST}:${BACKEND_PORT}${BACKEND_HEALTH_PATH}`);
}

function isHrisBackendServiceRunning() {
  if (process.platform !== 'win32') return Promise.resolve(true);
  return new Promise((resolve) => {
    let out = '';
    let cp;
    try {
      cp = spawn('sc', ['query', 'HRIS-Backend'], { windowsHide: true });
    } catch {
      resolve(false);
      return;
    }
    cp.stdout.on('data', (d) => { out += String(d || ''); });
    cp.on('error', () => resolve(false));
    cp.on('close', () => resolve(/RUNNING/i.test(out)));
  });
}

async function waitForHrisBackendServiceRunning(timeoutMs = BACKEND_SERVICE_WAIT_MS, shouldAbort, statusCb) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (typeof shouldAbort === 'function' && shouldAbort()) return false;
    if (await isHrisBackendServiceRunning()) return true;
    if (statusCb) statusCb({ message: 'Waiting for the HRIS-Backend service to start…' });
    await new Promise((r) => setTimeout(r, BACKEND_POLL_MS));
  }
  if (typeof shouldAbort === 'function' && shouldAbort()) return false;
  return isHrisBackendServiceRunning();
}

async function waitForBackendReady(timeoutMs = BACKEND_READY_TIMEOUT_MS, shouldAbort) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (typeof shouldAbort === 'function' && shouldAbort()) return false;
    if (await isBackendReady()) return true;
    await new Promise((r) => setTimeout(r, BACKEND_POLL_MS));
  }
  return isBackendReady();
}

function getBackendEntryCandidates() {
  const appPath = app.getAppPath();
  return [
    path.join(appPath, 'backend', 'server.js'),
    path.join(__dirname, '..', 'backend', 'server.js'),
    path.join(process.resourcesPath || '', 'backend', 'server.js'),
    path.join(process.resourcesPath || '', 'app', 'backend', 'server.js'),
  ];
}

function resolveBackendEntry() {
  return resolveAssetPath(...getBackendEntryCandidates());
}

function stopBackendProcess() {
  if (backendStopPromise) return backendStopPromise;
  if (!backendProcess || !backendStartedByApp) return Promise.resolve();
  const proc = backendProcess;
  const pid = proc.pid;
  backendProcess = null;
  backendStartedByApp = false;

  backendStopPromise = new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      backendStopPromise = null;
      resolve();
    };

    try {
      proc.once('exit', finish);
    } catch {
      // ignore
    }

    const tryForceKillTree = () => {
      if (process.platform === 'win32' && pid) {
        try {
          execFile('taskkill', ['/pid', String(pid), '/t', '/f'], { windowsHide: true }, () => finish());
          return;
        } catch {
          // fall through
        }
      }
      try { proc.kill('SIGKILL'); } catch {}
      finish();
    };

    try {
      // Graceful first where possible; on Windows SIGTERM maps to terminate.
      proc.kill();
    } catch {
      tryForceKillTree();
      return;
    }

    setTimeout(() => {
      // If still around, ensure child tree is terminated.
      tryForceKillTree();
    }, 3000);
  });

  return backendStopPromise;
}

async function ensureBackendStartedOrReady(statusCb) {
  statusCb({ message: 'Connecting to workspace…' });
  // Only reuse an already-ready backend in dev mode. Packaged builds must
  // attach to the HRIS-Backend Windows service, never to a stray dev backend
  // that happens to occupy port 5000 (which would make the app depend on the
  // VS Code/dev process and break Google auth/redirect origins).
  if (isDev && (await isBackendReady())) return { ok: true, started: false };
  if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };

  // Packaged (installed) builds are attach-only: the backend runs as the
  // HRIS-Backend Windows service. Never spawn a second backend process here,
  // or schedulers (reminders, accrual, retirement) would run twice.
  if (!isDev) {
    statusCb({ message: 'Checking backend service…' });
    const serviceRunning = await waitForHrisBackendServiceRunning(BACKEND_SERVICE_WAIT_MS, shouldAbortStartup, statusCb);
    if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.', canceled: true };
    if (!serviceRunning) {
      return { ok: false, reason: 'The DOTr HRIS backend service (HRIS-Backend) is not running. Start it from Services (or reinstall) and try again.' };
    }
    statusCb({ message: 'Waiting for backend service…' });
    const ready = await waitForBackendReady(BACKEND_READY_TIMEOUT_MS, shouldAbortStartup);
    if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };
    if (!ready) {
      return { ok: false, reason: 'The DOTr HRIS backend service is not running. Start the HRIS-Backend service and try again.' };
    }
    statusCb({ message: 'Server responding. Verifying database connection...' });
    try {
      const healthRes = await fetch(`http://${BACKEND_HOST}:${BACKEND_PORT}/api/health`);
      const health = await healthRes.json().catch(() => ({}));
      const db = health && health.database ? health.database : null;
      if (!health || health.ok !== true || !db || db.ok !== true) {
        const dbPort = db ? db.port : 3306;
        return { ok: false, reason: `Backend is running but cannot reach the database (port ${dbPort}). Check DB_HOST/DB_PORT/DB_PASSWORD/DB_NAME in the installed .env and restart the HRIS-Backend service.` };
      }
      statusCb({ message: `Database connected (${db.host}:${db.port}, ${db.name}).` });
    } catch (err) {
      return { ok: false, reason: `Backend is running but the database check failed: ${err && err.message ? err.message : 'unknown error'}.` };
    }
    statusCb({ message: 'Connecting frontend to backend...' });
    return { ok: true, started: false };
  }

  if (backendProcess && backendStartedByApp) {
    statusCb({ message: 'Starting backend server…' });
    const ready = await waitForBackendReady(BACKEND_READY_TIMEOUT_MS, shouldAbortStartup);
    if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };
    return ready ? { ok: true, started: true } : { ok: false, reason: 'Backend did not become ready in time.' };
  }

  // Give an externally managed backend (e.g. dev tooling) time to become ready
  // before spawning another instance.
  statusCb({ message: 'Starting backend server…' });
  const readySoon = await waitForBackendReady(8000, shouldAbortStartup);
  if (readySoon) return { ok: true, started: false };
  if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };

  const entry = resolveBackendEntry();
  if (!entry) {
    const ready = await waitForBackendReady(BACKEND_READY_TIMEOUT_MS - 8000, shouldAbortStartup);
    if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };
    if (ready) return { ok: true, started: false };
    return { ok: false, reason: 'Local server could not be started. Backend entry was not found.' };
  }

  statusCb({ message: 'Starting backend server…' });
  try {
    const spawnEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    if (!isDev) spawnEnv.ENV_FILE = INSTALLED_ENV_FILE;
    backendProcess = spawn(process.execPath, [entry], {
      cwd: path.dirname(entry),
      env: spawnEnv,
      stdio: 'ignore',
      windowsHide: true,
    });
    backendStartedByApp = true;
  } catch (err) {
    backendProcess = null;
    backendStartedByApp = false;
    return { ok: false, reason: 'Failed to start the local server.' };
  }

  let exitedEarly = false;
  let exitCode = null;
  const onExit = (code) => {
    exitedEarly = true;
    exitCode = code;
    if (backendProcess) {
      backendProcess = null;
      backendStartedByApp = false;
    }
  };
  backendProcess.once('exit', onExit);

  statusCb({ message: 'Starting backend server…' });
  const ready = await waitForBackendReady(BACKEND_READY_TIMEOUT_MS, () => exitedEarly || shouldAbortStartup());
  try { backendProcess && backendProcess.off('exit', onExit); } catch {}

  if (shouldAbortStartup()) {
    if (backendStartedByApp) await stopBackendProcess();
    return { ok: false, reason: 'Startup canceled.' };
  }
  if (ready) return { ok: true, started: backendStartedByApp };
  if (exitedEarly) {
    // Another process may already own the backend port (e.g. started by dev tooling).
    backendStartedByApp = false;
    backendProcess = null;
    const readyAfterExit = await waitForBackendReady(15000, shouldAbortStartup);
    if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };
    if (readyAfterExit) return { ok: true, started: false };
    return { ok: false, reason: `Local server stopped unexpectedly${exitCode != null ? ` (code ${exitCode})` : ''}. Check database connectivity and try again.` };
  }
  return { ok: false, reason: 'Local server did not respond in time. Check database connectivity and try again.' };
}

async function waitForFrontendDevServer(timeoutMs = FRONTEND_READY_TIMEOUT_MS) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (shouldAbortStartup()) return false;
    if (await httpGetOk(FRONTEND_DEV_URL, 2000)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  if (shouldAbortStartup()) return false;
  return httpGetOk(FRONTEND_DEV_URL, 2000);
}

function getFrontendProdPath() {
  const appPath = app.getAppPath();
  return resolveAssetPath(
    path.join(appPath, 'frontend', 'dist', 'index.html'),
    path.join(__dirname, '..', 'frontend', 'dist', 'index.html'),
    path.join(process.resourcesPath || '', 'frontend', 'dist', 'index.html'),
    path.join(process.resourcesPath || '', 'app', 'frontend', 'dist', 'index.html'),
  );
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  const { width, height } = getWindowBounds();
  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    center: true,
    show: false,
    icon: path.join(__dirname, 'assets', 'app-icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const savedZoom = loadZoom();
  const zoomFactor = savedZoom ?? 1;
  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.setZoomFactor(zoomFactor);
    mainWindow.maximize();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      try { shell.openExternal(url); } catch {}
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const target = new URL(url);
      const current = new URL(mainWindow.webContents.getURL());
      const sameOrigin = target.origin === current.origin;
      const allowedDevFrontend = isDev && target.origin === FRONTEND_DEV_URL;
      const allowedFile = target.protocol === 'file:';
      if (sameOrigin || allowedDevFrontend || allowedFile) return;
      event.preventDefault();
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const current = mainWindow.webContents.getZoomFactor();
    let factor;
    if (input.key === '=' || input.key === '+') {
      factor = Math.min(current * 1.1, MAX_ZOOM);
    } else if (input.key === '-' || input.key === '_') {
      factor = Math.max(current / 1.1, MIN_ZOOM);
    } else if (input.key === '0') {
      factor = 1;
    } else {
      return;
    }
    event.preventDefault();
    mainWindow.webContents.setZoomFactor(factor);
    saveZoom(factor);
  });

  mainWindow.on('close', (e) => {
    if (isShuttingDown) return;
    if (!confirmClose(mainWindow)) e.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (destroyingMainWindow) {
      destroyingMainWindow = false;
      return;
    }
    if (!isShuttingDown) requestAppShutdown();
  });
  return mainWindow;
}

async function loadFrontendIntoMain(statusCb) {
  if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };
  const win = createMainWindow();
  if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };
  statusCb({ message: 'Loading user interface…' });

  if (isDev && !isClientMode) {
    const devReady = await waitForFrontendDevServer();
    if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.' };
    if (!devReady) {
      return { ok: false, reason: 'Frontend development server is not available.' };
    }
  } else if (isClientMode) {
    if (!resolvedServerUrl) {
      return { ok: false, reason: 'No HRIS server URL is available.' };
    }
  }
  // Packaged admin builds load the UI from the backend origin (see below);
  // no local file path check is needed because Express serves frontend/dist.

  return new Promise((resolve) => {
    let settled = false;
    let readyWaitTimer = null;
    const loadTimeout = setTimeout(() => {
      const target = isClientMode ? resolvedServerUrl : `http://localhost:${BACKEND_PORT}/`;
      logStartup(`load timeout after ${isClientMode ? CLIENT_LOAD_TIMEOUT_MS : FRONTEND_READY_TIMEOUT_MS}ms (${target})`);
      finish({ ok: false, reason: `The server did not send the application page (${target}).` });
    }, isClientMode ? CLIENT_LOAD_TIMEOUT_MS : FRONTEND_READY_TIMEOUT_MS);

    const cleanup = () => {
      clearTimeout(loadTimeout);
      if (readyWaitTimer) clearTimeout(readyWaitTimer);
      try { ipcMain.removeListener('app:ready', onAppReady); } catch {}
      try {
        win.webContents.removeListener('dom-ready', onPageReady);
        win.webContents.removeListener('did-finish-load', onPageReady);
        win.webContents.removeListener('did-fail-load', onDidFailLoad);
        win.webContents.removeListener('render-process-gone', onRenderGone);
      } catch {}
    };

    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const onAppReady = (event) => {
      if (!win || win.isDestroyed()) return;
      if (event.sender !== win.webContents) return;
      if (shouldAbortStartup()) return finish({ ok: false, reason: 'Startup canceled.' });
      finish({ ok: true });
    };

    // `dom-ready` fires when the document itself arrived. `did-finish-load`
    // waits for every sub-resource, so one slow image kept the splash on screen
    // until the timeout. Use whichever comes first, then wait a short moment
    // for the renderer bootstrap (app:ready) so the splash does not close on a
    // blank screen.
    const onPageReady = () => {
      if (settled || readyWaitTimer) return;
      if (shouldAbortStartup()) return finish({ ok: false, reason: 'Startup canceled.' });
      statusCb({ message: 'Preparing workspace…' });
      readyWaitTimer = setTimeout(() => {
        if (shouldAbortStartup()) return finish({ ok: false, reason: 'Startup canceled.' });
        finish({ ok: true });
      }, READY_FALLBACK_MS);
    };

    // Chromium reports aborted navigations (redirects) and sub-frame failures
    // here; only a failed main page is a real startup error.
    const onDidFailLoad = (_e, code, desc, _url, isMainFrame) => {
      if (isMainFrame === false || code === -3) return;
      if (shouldAbortStartup()) return finish({ ok: false, reason: 'Startup canceled.' });
      logStartup(`did-fail-load ${code} ${desc || ''}`);
      finish({ ok: false, reason: `Failed to load application${desc ? `: ${desc}` : ''}.` });
    };

    const onRenderGone = (_e, details) => {
      logStartup(`render-process-gone ${details && details.reason ? details.reason : ''}`);
      if (shouldAbortStartup()) return finish({ ok: false, reason: 'Startup canceled.' });
      finish({ ok: false, reason: 'The application window stopped working. Please try again.' });
    };

    ipcMain.on('app:ready', onAppReady);
    win.webContents.once('dom-ready', onPageReady);
    win.webContents.once('did-finish-load', onPageReady);
    win.webContents.on('did-fail-load', onDidFailLoad);
    win.webContents.on('render-process-gone', onRenderGone);

    if (isClientMode) {
      win.loadURL(resolvedServerUrl).catch((err) => finish({ ok: false, reason: err?.message || 'Failed to load application.' }));
    } else if (isDev) {
      win.loadURL(FRONTEND_DEV_URL).catch((err) => finish({ ok: false, reason: err?.message || 'Failed to load application.' }));
    } else {
      // Packaged admin build: UI is served by the backend on the same origin as
      // the API. Use `localhost` (not 127.0.0.1) so the origin matches the
      // redirect URIs already registered in Google Cloud Console for dev builds.
      // Do not use loadFile() (see docs/DEPLOYMENT_GUIDE.md §1).
      win.loadURL(`http://localhost:${BACKEND_PORT}/`).catch((err) => finish({ ok: false, reason: err?.message || 'Failed to load application.' }));
    }
  });
}

async function transitionToMainWindow() {
  if (shouldAbortStartup()) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  // Ensure main window is shown only after frontend finished loading.
  if (!mainWindow.isVisible()) mainWindow.show();
  try { mainWindow.focus(); } catch {}
  // Smooth handoff: close splash after main is shown (programmatic, not a user quit).
  setTimeout(() => closeSplashWindow(), SPLASH_FADE_MS);
}

// --- Server discovery (admin side): broadcast our URL so clients can find us.
// One packet per IPv4 interface with that interface's own address in the URL,
// sent to its subnet broadcast so hotspot and LAN clients both hear it.
let discoverySocket = null;
let discoveryTimer = null;
function startDiscoveryBroadcast(port) {
  stopDiscoveryBroadcast();
  const entries = getLocalIPv4Entries();
  if (entries.length === 0) return;
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  sock.on('error', () => {});
  sock.bind(() => {
    try { sock.setBroadcast(true); } catch {}
    const send = () => {
      for (const entry of entries) {
        const buf = Buffer.from(JSON.stringify({ type: 'hris-server', url: `http://${entry.address}:${port}` }));
        for (const dest of [entry.broadcast, '255.255.255.255']) {
          try { sock.send(buf, 0, buf.length, DISCOVERY_PORT, dest); } catch {}
        }
      }
    };
    send();
    discoveryTimer = setInterval(send, DISCOVERY_INTERVAL_MS);
  });
  discoverySocket = sock;
}
function stopDiscoveryBroadcast() {
  if (discoveryTimer) { clearInterval(discoveryTimer); discoveryTimer = null; }
  if (discoverySocket) { try { discoverySocket.close(); } catch {} discoverySocket = null; }
}

// --- Client discovery: listen for an admin broadcast and return its URL.
function discoverServer(timeoutMs) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    let done = false;
    const finish = (url) => {
      if (done) return;
      done = true;
      try { sock.close(); } catch {}
      resolve(url);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    sock.on('error', () => {});
    sock.on('message', (msg) => {
      try {
        const data = JSON.parse(msg.toString());
        if (data && data.type === 'hris-server' && typeof data.url === 'string' && /^https?:\/\//i.test(data.url)) {
          clearTimeout(timer);
          finish(String(data.url).trim().replace(/\/+$/, ''));
        }
      } catch {}
    });
    sock.bind(DISCOVERY_PORT, () => {
      try { sock.setBroadcast(true); } catch {}
    });
  });
}

// --- Tailscale discovery: find the HRIS server on the tailnet. Works from any
// network without LAN broadcast when Tailscale is installed on this PC and is
// signed in to a tailnet where the server is an approved device. A device that
// still waits for approval cannot send or receive tailnet traffic, so its
// probes fail and startup falls back to LAN discovery and the manual prompt.
const TAILSCALE_STATUS_TIMEOUT_MS = 4000;
const TAILSCALE_PROBE_TIMEOUT_MS = 1800;
const TAILSCALE_MAX_PEERS = 20;

function getTailscaleExe() {
  const candidates = [];
  if (process.env.ProgramFiles) candidates.push(path.join(process.env.ProgramFiles, 'Tailscale', 'tailscale.exe'));
  if (process.env['ProgramFiles(x86)']) candidates.push(path.join(process.env['ProgramFiles(x86)'], 'Tailscale', 'tailscale.exe'));
  candidates.push('C:\\Program Files\\Tailscale\\tailscale.exe', 'C:\\Program Files (x86)\\Tailscale\\tailscale.exe');
  for (const candidate of candidates) {
    try { if (candidate && fs.existsSync(candidate)) return candidate; } catch {}
  }
  return process.platform === 'win32' ? '' : 'tailscale';
}

function runTailscale(args, timeoutMs) {
  return new Promise((resolve) => {
    const exe = getTailscaleExe();
    if (!exe) { resolve(''); return; }
    execFile(exe, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? '' : String(stdout || ''));
    });
  });
}

function getTailscalePeerUrls(statusJson) {
  try {
    const data = JSON.parse(statusJson);
    const peers = data && data.Peer && typeof data.Peer === 'object' ? Object.values(data.Peer) : [];
    const urls = [];
    for (const peer of peers) {
      if (!peer || peer.Online === false) continue;
      const ips = Array.isArray(peer.TailscaleIPs) ? peer.TailscaleIPs : [];
      // Tailscale IPv4 addresses are in the 100.64.0.0/10 range.
      const ipv4 = ips.find((ip) => /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(String(ip)));
      if (ipv4) urls.push(`http://${ipv4}:${BACKEND_PORT}`);
    }
    return [...new Set(urls)].slice(0, TAILSCALE_MAX_PEERS);
  } catch {
    return [];
  }
}

async function probeHrisServer(url, timeoutMs) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${url}/api/health`, { signal: controller.signal });
      if (!res.ok) return false;
      const body = await res.json().catch(() => null);
      return Boolean(body && body.ok === true);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

async function discoverServerViaTailscale(timeoutMs, statusJson) {
  if (!isClientMode) return null;
  const status = statusJson || await runTailscale(['status', '--json'], Math.min(TAILSCALE_STATUS_TIMEOUT_MS, timeoutMs));
  if (!status) return null;
  const candidates = getTailscalePeerUrls(status);
  if (candidates.length === 0) return null;
  const results = await Promise.all(candidates.map((url) => probeHrisServer(url, TAILSCALE_PROBE_TIMEOUT_MS).then((ok) => (ok ? url : null))));
  return results.find(Boolean) || null;
}

// Reports the local Tailscale state and whether the HRIS server answers on the
// tailnet, without touching the current connection (settings test button).
async function getTailscaleReport(timeoutMs) {
  const exe = getTailscaleExe();
  if (!exe) return { installed: false, state: '', selfAddress: '', peersOnline: 0, foundUrl: null };
  const statusJson = await runTailscale(['status', '--json'], Math.min(TAILSCALE_STATUS_TIMEOUT_MS, timeoutMs));
  let state = '';
  let selfAddress = '';
  let peersOnline = 0;
  try {
    const data = JSON.parse(statusJson);
    state = String(data?.BackendState || '');
    const selfIps = Array.isArray(data?.Self?.TailscaleIPs) ? data.Self.TailscaleIPs : [];
    selfAddress = String(selfIps.find((ip) => /^100\./.test(String(ip))) || '');
    peersOnline = Object.values(data?.Peer || {}).filter((peer) => peer && peer.Online !== false).length;
  } catch {}
  const foundUrl = state === 'Running' ? await discoverServerViaTailscale(timeoutMs, statusJson) : null;
  return { installed: true, state, selfAddress, peersOnline, foundUrl };
}

// Runs the LAN UDP search and the Tailscale search together; the first server
// that answers wins. Resolves { url, method } or null before the timeout.
function discoverAnyServer(timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    let remaining = 2;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, timeoutMs);
    const onResult = (result) => {
      if (settled) return;
      if (result && result.url) {
        settled = true;
        clearTimeout(timer);
        resolve(result);
        return;
      }
      remaining -= 1;
      if (remaining <= 0) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };
    discoverServer(timeoutMs).then((url) => onResult(url ? { url, method: 'lan' } : null), () => onResult(null));
    discoverServerViaTailscale(timeoutMs).then((url) => onResult(url ? { url, method: 'tailscale' } : null), () => onResult(null));
  });
}

// Default IPv4 gateway of this PC, used to tell a server hotspot (the server
// is the gateway) from an ordinary router. Cached briefly; PowerShell is only
// queried on Windows.
let gatewayCache = { value: '', at: 0 };
function getDefaultGateway() {
  if (process.platform !== 'win32') return Promise.resolve('');
  if (Date.now() - gatewayCache.at < 30000) return Promise.resolve(gatewayCache.value);
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', "Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1 -ExpandProperty NextHop"],
      { timeout: 4000, windowsHide: true },
      (err, stdout) => {
        const value = err ? '' : String(stdout || '').trim().split(/\r?\n/)[0].trim();
        gatewayCache = { value, at: Date.now() };
        resolve(value);
      },
    );
  });
}

function serverHostOf(url) {
  try { return url ? new URL(url).hostname : ''; } catch { return ''; }
}

async function getConnectionInfo() {
  const entries = getLocalIPv4Entries();
  const host = serverHostOf(resolvedServerUrl);
  const gateway = resolvedServerUrl && !isTailscaleHost(host) ? await getDefaultGateway() : '';
  return {
    isClientMode,
    serverUrl: resolvedServerUrl,
    method: connectionMethod,
    methodLabel: connectionMethodLabel(connectionMethod),
    path: resolvedServerUrl ? classifyServerPath(host, entries, gateway) : null,
    localAddresses: entries.map((entry) => `${entry.name}: ${entry.address}`),
  };
}

// Tests every path at once (current address, LAN broadcast, Tailscale) without
// changing or disabling the connection in use.
async function testConnectionPaths() {
  const entries = getLocalIPv4Entries();
  const host = serverHostOf(resolvedServerUrl);
  const [reachable, lanUrl, tailscale, gateway] = await Promise.all([
    resolvedServerUrl ? probeHrisServer(resolvedServerUrl, 4000) : Promise.resolve(false),
    discoverServer(4000),
    getTailscaleReport(4000),
    resolvedServerUrl && !isTailscaleHost(host) ? getDefaultGateway() : Promise.resolve(''),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    serverUrl: resolvedServerUrl,
    path: resolvedServerUrl ? classifyServerPath(host, entries, gateway) : null,
    address: { url: resolvedServerUrl, reachable },
    lan: { foundUrl: lanUrl || null },
    tailscale,
  };
}

// Sync IPC so the renderer can read the resolved server URL at module load time.
ipcMain.on('hris:getServerUrl', (event) => {
  event.returnValue = resolvedServerUrl;
});
ipcMain.handle('hris:connectionInfo', () => getConnectionInfo());
ipcMain.handle('hris:connectionTest', () => testConnectionPaths());

ipcMain.handle('app:version', () => app.getVersion());

// Path of the installer this process downloaded. installUpdate only accepts
// this file, so the renderer (or anything that reaches the IPC channel) cannot
// execute an arbitrary .exe.
let pendingInstallerPath = null;
// The download currently running, if any. Lets updates:cancel stop it and
// remove the partial file.
let activeDownload = null;

function getUpdateDownloadDir() {
  return path.join(app.getPath('downloads'), isClientMode ? 'DOTr-HRIS-Client' : 'DOTr-HRIS');
}

// Removes older in-app update setup files from the download folder so every
// update does not leave a large setup behind. Only files named like this app's
// own setup are touched, and the just-downloaded file is kept. A file in use
// (for example a setup that is still running) is skipped and logged.
function cleanupOldInstallers(dir, keepName) {
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || entry.name === keepName) continue;
      if (!INSTALLER_ASSET_RE.test(entry.name)) continue;
      try {
        fs.unlinkSync(path.join(dir, entry.name));
        logUpdate(`removed old installer: ${entry.name}`);
      } catch (err) {
        logUpdate(`could not remove old installer ${entry.name}: ${String(err?.message || err)}`);
      }
    }
  } catch (err) {
    logUpdate(`old installer cleanup failed: ${String(err?.message || err)}`);
  }
}

// Free space the update needs. The installation figure matches the setup
// preflight in installer/scripts/setup-database.ps1 (MySQL, its data files and
// the installed app need about 2 GB on the drive that holds the app). The
// downloaded setup file needs its own space on the download drive.
const REQUIRED_INSTALL_FREE_BYTES = 2 * 1024 ** 3;
function getFreeBytes(dir) {
  try {
    let target = dir;
    while (target && !fs.existsSync(target)) {
      const parent = path.dirname(target);
      if (parent === target) break;
      target = parent;
    }
    if (!target) return null;
    const stats = fs.statfsSync(target);
    return Number(stats.bavail) * Number(stats.bsize);
  } catch {
    return null;
  }
}
function getUpdateSpace(downloadSize) {
  const downloadDir = getUpdateDownloadDir();
  const defaultInstallDir = isClientMode ? 'C:\\Program Files\\DOTr HRIS Client' : 'C:\\Program Files\\DOTr HRIS';
  const installDir = app.isPackaged ? path.dirname(app.getPath('exe')) : defaultInstallDir;
  const downloadRoot = path.parse(downloadDir).root;
  const installRoot = path.parse(installDir).root;
  const sameDrive = downloadRoot.toLowerCase() === installRoot.toLowerCase();
  const downloadBytes = Math.max(0, Number(downloadSize) || 0);
  const downloadFreeBytes = getFreeBytes(downloadDir);
  const installFreeBytes = getFreeBytes(installDir);
  const installRequiredBytes = REQUIRED_INSTALL_FREE_BYTES + (sameDrive ? downloadBytes : 0);
  const downloadRequiredBytes = sameDrive ? installRequiredBytes : downloadBytes;
  const enough = (downloadFreeBytes == null || downloadFreeBytes >= downloadRequiredBytes)
    && (installFreeBytes == null || installFreeBytes >= installRequiredBytes);
  return {
    enough,
    sameDrive,
    installDrive: installRoot.replace(/[\\/]+$/, ''),
    downloadDrive: downloadRoot.replace(/[\\/]+$/, ''),
    installRequiredBytes,
    downloadRequiredBytes,
    installFreeBytes,
    downloadFreeBytes,
  };
}

ipcMain.handle('updates:space', (_event, downloadSize) => getUpdateSpace(downloadSize));

ipcMain.handle('updates:check', async () => {
  const current = app.getVersion();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch('https://api.github.com/repos/JOhnKien01/hr-system/releases/latest', {
      headers: { 'User-Agent': 'DOTr-HRIS', 'Accept': 'application/vnd.github+json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      logUpdate(`check failed: GitHub returned HTTP ${res.status}`);
      return { current, latest: null, updateAvailable: false, url: null };
    }
    const data = await res.json();
    const latest = String(data.tag_name || '').replace(/^v/, '');
    const url = data.html_url || 'https://github.com/JOhnKien01/hr-system/releases/latest';
    const updateAvailable = Boolean(latest) && compareVersions(latest, current) > 0;
    // Prefer the packaged installer asset so the app can download it directly.
    const assets = Array.isArray(data.assets) ? data.assets : [];
    // Only this app's setup asset: the server never downloads the client
    // setup (and the client never downloads the server setup). No generic
    // ".exe" fallback, so a release cannot install the wrong app.
    const installerAsset = assets.find((a) => INSTALLER_ASSET_RE.test(a && a.name));
    if (updateAvailable) logUpdate(`update available: ${current} -> ${latest} (${installerAsset ? installerAsset.name : 'no installer asset'})`);
    return {
      current,
      latest,
      updateAvailable,
      url,
      downloadUrl: installerAsset ? installerAsset.browser_download_url : null,
      assetName: installerAsset ? installerAsset.name : null,
      assetSize: installerAsset ? installerAsset.size : 0,
      // GitHub fills this for uploaded assets; null on older releases.
      assetDigest: installerAsset && typeof installerAsset.digest === 'string' ? installerAsset.digest : null,
      space: getUpdateSpace(installerAsset ? installerAsset.size : 0),
      name: data.name || '',
      notes: data.body || '',
      publishedAt: data.published_at || '',
    };
  } catch (err) {
    logUpdate(`check failed: ${String(err?.message || err)}`);
    return { current, latest: null, updateAvailable: false, url: null };
  }
});

ipcMain.handle('shell:open-external', async (_event, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return { ok: false };
  try {
    await shell.openExternal(url);
    return { ok: true };
  } catch {
    return { ok: false };
  }
});

ipcMain.handle('updates:download', async (event, downloadUrl, assetName, expectedDigest, token) => {
  if (typeof downloadUrl !== 'string' || !/^https?:\/\//i.test(downloadUrl)) return { ok: false, error: 'invalid url' };
  if (activeDownload) return { ok: false, error: 'A download is already running.' };
  const downloadToken = typeof token === 'string' && token ? token : `dl-${Date.now()}`;
  const crypto = require('node:crypto');
  // basename: an asset name must never be able to escape the download folder.
  const defaultName = isClientMode ? 'DOTr-HRIS-Client-Setup-update.exe' : 'DOTr-HRIS-Setup-Server-update.exe';
  const name = path.basename(typeof assetName === 'string' && assetName ? assetName : defaultName);
  const targetDir = getUpdateDownloadDir();
  try { fs.mkdirSync(targetDir, { recursive: true }); } catch {}
  const targetPath = path.join(targetDir, name);
  const expected = typeof expectedDigest === 'string' && /^sha256:[0-9a-f]{64}$/i.test(expectedDigest.trim())
    ? expectedDigest.trim().toLowerCase().slice('sha256:'.length)
    : null;
  const controller = new AbortController();
  activeDownload = { token: downloadToken, controller, canceled: false };
  const isCanceled = () => Boolean(activeDownload && activeDownload.canceled);
  let fileStream = null;
  logUpdate(`download start: ${name} -> ${targetPath}`);
  try {
    const res = await fetch(downloadUrl, { redirect: 'follow', signal: controller.signal });
    if (!res.ok) {
      logUpdate(`download failed: HTTP ${res.status}`);
      return { ok: false, error: `HTTP ${res.status}` };
    }
    if (!res.body) {
      logUpdate('download failed: empty response body');
      return { ok: false, error: 'The download returned no data.' };
    }
    const total = Number(res.headers.get('content-length') || 0);
    const hash = crypto.createHash('sha256');
    let received = 0;
    // pipeline applies backpressure and reports both read and disk-write errors
    // (disk full, blocked folder, removed drive) to this catch block instead of
    // crashing the desktop process with an unhandled stream error.
    const progress = new Transform({
      transform(chunk, _encoding, callback) {
        hash.update(chunk);
        received += chunk.length;
        try { event.sender.send('updates:progress', { token: downloadToken, received, total }); } catch {}
        callback(null, chunk);
      },
    });
    fileStream = fs.createWriteStream(targetPath);
    await pipeline(Readable.fromWeb(res.body), progress, fileStream);
    if (isCanceled()) {
      logUpdate('download canceled');
      try { fs.unlinkSync(targetPath); } catch {}
      return { ok: false, canceled: true, error: 'Download canceled.' };
    }
    if (expected) {
      const actual = hash.digest('hex');
      if (actual !== expected) {
        logUpdate(`download checksum mismatch: expected ${expected}, got ${actual}`);
        try { fs.unlinkSync(targetPath); } catch {}
        return { ok: false, error: 'The downloaded installer failed its SHA-256 check and was deleted. Download it from the release page instead.' };
      }
    }
    logUpdate(`download complete: ${received} bytes, checksum ${expected ? 'verified' : 'not provided'}`);
    pendingInstallerPath = targetPath;
    cleanupOldInstallers(targetDir, name);
    return { ok: true, path: targetPath, verified: Boolean(expected) };
  } catch (err) {
    try { if (fileStream) fileStream.destroy(); } catch {}
    if (isCanceled()) {
      logUpdate('download canceled');
      try { fs.unlinkSync(targetPath); } catch {}
      return { ok: false, canceled: true, error: 'Download canceled.' };
    }
    logUpdate(`download failed: ${String(err?.message || err)}`);
    try { fs.unlinkSync(targetPath); } catch {}
    return { ok: false, error: String(err?.message || err) };
  } finally {
    if (activeDownload && activeDownload.token === downloadToken) activeDownload = null;
  }
});

ipcMain.handle('updates:cancel', async (_event, token) => {
  if (!activeDownload) return { ok: false, error: 'No download is running.' };
  if (typeof token === 'string' && token && activeDownload.token !== token) {
    return { ok: false, error: 'No download is running.' };
  }
  activeDownload.canceled = true;
  try { activeDownload.controller.abort(); } catch {}
  return { ok: true };
});

ipcMain.handle('updates:install', async (_event, filePath) => {
  if (typeof filePath !== 'string') return { ok: false, error: 'invalid path' };
  if (!pendingInstallerPath || filePath !== pendingInstallerPath) {
    return { ok: false, error: 'Download the update from this window before installing it.' };
  }
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: 'The downloaded setup file is missing. Download the update again.' };
  }
  // Start setup elevated (Windows shows the UAC prompt) with /update so it runs
  // in short update mode, and /LOG so Inno Setup writes its full log to
  // ProgramData\HRIS\Logs\update-setup.log. The app stays open on purpose:
  // setup closes it when it starts copying files, so a canceled UAC prompt
  // leaves the app usable.
  try { fs.mkdirSync(UPDATE_LOG_DIR, { recursive: true }); } catch {}
  const setupArgs = `/update=1 /LOG="${UPDATE_SETUP_LOG_FILE}"`;
  logUpdate(`install requested: ${filePath}`);
  logUpdate(`launching setup elevated: ${setupArgs}`);
  return await new Promise((resolve) => {
    const script = "$ErrorActionPreference='Stop'; Start-Process -FilePath $env:HRIS_SETUP_PATH -ArgumentList $env:HRIS_SETUP_ARGS -Verb RunAs";
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      env: { ...process.env, HRIS_SETUP_PATH: filePath, HRIS_SETUP_ARGS: setupArgs },
      windowsHide: true,
      stdio: 'ignore',
    });
    let settled = false;
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      logUpdate(`setup launch failed: ${String(err?.message || err)}`);
      resolve({ ok: false, error: String(err?.message || err) });
    });
    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      if (code === 0) {
        logUpdate('setup launched (UAC accepted)');
        resolve({ ok: true });
      } else {
        logUpdate(`setup launch failed: launcher exit code ${code} (UAC canceled or setup could not start)`);
        resolve({ ok: false, error: 'The update was not started. The Windows permission prompt was canceled or setup could not start.' });
      }
    });
  });
});

let pendingConnectResolver = null;

function promptForServerUrl() {
  return new Promise((resolve) => {
    pendingConnectResolver = resolve;
    const win = new BrowserWindow({
      width: 460,
      height: 260,
      resizable: false,
      center: true,
      show: true,
      title: 'Connect to HRIS server',
      parent: splashWindow && !splashWindow.isDestroyed() ? splashWindow : undefined,
      modal: true,
      webPreferences: {
        preload: path.join(__dirname, 'connect-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    win.loadFile(path.join(__dirname, 'connect.html')).catch(() => {});
    win.on('closed', () => {
      if (pendingConnectResolver) {
        const r = pendingConnectResolver;
        pendingConnectResolver = null;
        r(null);
      }
    });
  });
}

// IPC for the connect prompt.
ipcMain.on('connect:submit', (_event, url) => {
  if (pendingConnectResolver) {
    const r = pendingConnectResolver;
    pendingConnectResolver = null;
    r(String(url || ''));
  }
});
ipcMain.on('connect:cancel', () => {
  if (pendingConnectResolver) {
    const r = pendingConnectResolver;
    pendingConnectResolver = null;
    r(null);
  }
});

async function checkServerReachable(url) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const target = `${String(url).replace(/\/+$/, '')}/api/health`;
    const res = await fetch(target, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function runStartupAttempt() {
  // Returns { ok, reason, canceled }.
  if (isClientMode) {
    // A saved server address can go stale (the admin IP changed, or the
    // hotspot was restarted). Check health first, then discover again instead
    // of failing on the old address.
    if (resolvedServerUrl) {
      sendSplashStatus({ message: `Checking HRIS server at ${resolvedServerUrl}…` });
      const reachable = await checkServerReachable(resolvedServerUrl);
      if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.', canceled: true };
      if (!reachable) {
        sendSplashStatus({ message: 'Saved server is not reachable. Searching for HRIS server on the network…' });
        resolvedServerUrl = null;
        connectionMethod = null;
        if (!CLIENT_SERVER_URL) saveClientConfig({});
      }
    }
    if (!resolvedServerUrl) {
      sendSplashStatus({ message: 'Searching for HRIS server on the network or Tailscale…' });
      const found = await discoverAnyServer(DISCOVERY_TIMEOUT_MS);
      if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.', canceled: true };
      if (found) {
        resolvedServerUrl = found.url;
        connectionMethod = found.method;
        saveClientConfig({ serverUrl: found.url });
        sendSplashStatus({ message: `Found server at ${found.url} (${connectionMethodLabel(found.method)})` });
      } else {
        sendSplashStatus({ message: 'No server found. Please enter the server address.' });
        const entered = await promptForServerUrl();
        if (shouldAbortStartup()) return { ok: false, reason: 'Startup canceled.', canceled: true };
        const cleaned = normalizeServerUrl(entered);
        if (!cleaned) {
          return { ok: false, reason: 'No valid HRIS server address provided. Example: http://192.168.137.1:5000' };
        }
        resolvedServerUrl = cleaned;
        connectionMethod = 'manual';
        saveClientConfig({ serverUrl: cleaned });
        sendSplashStatus({ message: `Connecting to ${cleaned}…` });
      }
    } else {
      sendSplashStatus({ message: `Connecting to ${resolvedServerUrl}…` });
    }
  } else {
    // Admin/server mode: broadcast our URL so clients can auto-discover us.
    startDiscoveryBroadcast(BACKEND_PORT);
    const backend = await ensureBackendStartedOrReady((p) => sendSplashStatus(p));
    if (shouldAbortStartup()) {
      if (backendStartedByApp) await stopBackendProcess();
      return { ok: false, reason: 'Startup canceled.', canceled: true };
    }
    if (!backend.ok) {
      if (backendStartedByApp) await stopBackendProcess();
      return { ok: false, reason: backend.reason || 'Startup failed.' };
    }
  }

  const frontend = await loadFrontendIntoMain((p) => sendSplashStatus(p));
  if (shouldAbortStartup()) {
    if (backendStartedByApp) await stopBackendProcess();
    return { ok: false, reason: 'Startup canceled.', canceled: true };
  }
  if (!frontend.ok) {
    if (backendStartedByApp) await stopBackendProcess();
    return { ok: false, reason: frontend.reason || 'Startup failed.' };
  }
  return { ok: true };
}

async function runStartupSequence() {
  if (startupInProgress || isShuttingDown) return;
  startupInProgress = true;
  startupCancelled = false;
  try {
    createSplashWindow();
    sendSplashStatus({ message: 'Initializing application…' });

    let lastReason = '';
    for (let attempt = 1; attempt <= STARTUP_MAX_ATTEMPTS; attempt++) {
      if (shouldAbortStartup()) return;
      if (attempt > 1) {
        // Clean up any partial state from the previous attempt before retrying.
        destroyMainWindow();
        if (backendStartedByApp) await stopBackendProcess();
        sendSplashStatus({ message: `Retrying startup (attempt ${attempt} of ${STARTUP_MAX_ATTEMPTS})…` });
        await new Promise((r) => setTimeout(r, STARTUP_RETRY_DELAY_MS));
        if (shouldAbortStartup()) return;
        sendSplashStatus({ message: 'Initializing application…' });
      }

      const result = await runStartupAttempt();
      if (result.canceled) return;
      if (result.ok) {
        await transitionToMainWindow();
        if (pendingProtocolUrl) {
          const url = pendingProtocolUrl;
          pendingProtocolUrl = null;
          handleProtocolUrl(url);
        }
        return;
      }
      lastReason = result.reason || lastReason;
      // Auto-retry: do not surface the manual Retry button until all attempts fail.
    }

    // All automatic attempts failed: surface the error (and the manual Retry button).
    logStartup(`startup failed: ${lastReason || 'unknown reason'}`);
    sendSplashStatus({ message: lastReason || 'Startup failed.', error: true });
    if (backendStartedByApp) await stopBackendProcess();
  } finally {
    startupInProgress = false;
  }
}

ipcMain.handle('splash:retry', async () => {
  if (isShuttingDown || startupInProgress) return { ok: false, busy: true };
  startupCancelled = false;
  // Clean up any previous failed startup resources/processes started by app.
  destroyMainWindow();
  if (backendStartedByApp) await stopBackendProcess();
  setTimeout(() => { runStartupSequence(); }, 50);
  return { ok: true };
});

// Google sign-in window: our toolbar page sits in the window's own webContents
// and the Google page renders in a child WebContentsView below the 48px bar.
// While the Saved accounts panel is open, the child view is detached so the
// panel fills the whole window and the Google login page is not shown. Each
// saved Google account has its own persistent Electron session, so one account
// can be removed without clearing the others. "Remove all" stays as a safety
// net (it also clears Google data left in the default session by older
// versions).
const GOOGLE_AUTH_TOOLBAR_HEIGHT = 48;
const GOOGLE_COOKIE_ROOTS = ['google.com', 'googleusercontent.com', 'gstatic.com', 'youtube.com', 'googleapis.com'];
const GOOGLE_STORAGE_ORIGINS = [
  'https://accounts.google.com',
  'https://www.google.com',
  'https://google.com',
  'https://accounts.youtube.com',
  'https://consent.google.com',
  'https://myaccount.google.com',
];
const GOOGLE_ACCOUNT_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Toolbar webContents id -> entry { authWin, googleView, startUrl, ... }.
const googleAuthEntries = new Map();

function isGoogleCookieDomain(domain) {
  const value = String(domain || '').replace(/^\./, '').toLowerCase();
  return GOOGLE_COOKIE_ROOTS.some((root) => value === root || value.endsWith(`.${root}`));
}

async function clearGoogleSessionData(ses) {
  try {
    const cookies = await ses.cookies.get({});
    for (const cookie of cookies) {
      if (!isGoogleCookieDomain(cookie.domain)) continue;
      const host = String(cookie.domain || '').replace(/^\./, '');
      try {
        await ses.cookies.remove(`https://${host}${cookie.path || '/'}`, cookie.name);
      } catch {}
    }
  } catch {}
  for (const origin of GOOGLE_STORAGE_ORIGINS) {
    try {
      await ses.clearStorageData({
        origin,
        storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage', 'websql'],
      });
    } catch {}
  }
}

function googleAccountsFilePath() {
  return path.join(app.getPath('userData'), 'google-accounts.json');
}

function loadGoogleAccounts() {
  try {
    const parsed = JSON.parse(fs.readFileSync(googleAccountsFilePath(), 'utf8'));
    const list = Array.isArray(parsed) ? parsed : parsed && parsed.accounts;
    if (!Array.isArray(list)) return [];
    return list
      .filter((item) => item && typeof item.id === 'string' && /^[a-f0-9]{6,32}$/.test(item.id) && typeof item.email === 'string' && GOOGLE_ACCOUNT_EMAIL_RE.test(item.email))
      .map((item) => ({ id: item.id, email: item.email.trim().toLowerCase(), lastUsedAt: Number(item.lastUsedAt) || 0 }))
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt);
  } catch {
    return [];
  }
}

function saveGoogleAccounts(accounts) {
  try {
    const file = googleAccountsFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ version: 1, accounts }, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function newGoogleAccountId() {
  return require('node:crypto').randomBytes(6).toString('hex');
}

function googleAccountPartition(id) {
  return `persist:google-${id}`;
}

async function clearGoogleAccountSession(id) {
  if (!id) return;
  try {
    await clearGoogleSessionData(session.fromPartition(googleAccountPartition(id)));
  } catch {}
}

// Google sign-in runs in a per-account session partition, so it no longer
// shares cookies with the main window's default session. The app's own login
// cookie (the server session) is not a Google cookie and must be copied both
// ways: default -> partition before sign-in (Link Google while logged in) and
// partition -> default after sign-in (so the main window is logged in).
async function copyAppCookies(fromSession, toSession) {
  try {
    const cookies = await fromSession.cookies.get({});
    for (const cookie of cookies) {
      if (isGoogleCookieDomain(cookie.domain)) continue;
      const host = String(cookie.domain || '').replace(/^\./, '');
      if (!host) continue;
      const path = cookie.path || '/';
      const details = {
        url: `${cookie.secure ? 'https' : 'http'}://${host}${path}`,
        name: cookie.name,
        value: cookie.value,
        path,
        secure: Boolean(cookie.secure),
        httpOnly: Boolean(cookie.httpOnly),
        sameSite: cookie.sameSite || 'unspecified',
      };
      if (cookie.domain && cookie.domain !== host) details.domain = cookie.domain;
      if (typeof cookie.expirationDate === 'number') details.expirationDate = cookie.expirationDate;
      try {
        await toSession.cookies.set(details);
      } catch {}
    }
  } catch {}
}

function layoutGoogleEntry(entry) {
  if (!entry || !entry.authWin || entry.authWin.isDestroyed()) return;
  if (!entry.googleView || entry.googleView.webContents.isDestroyed()) return;
  const [width, height] = entry.authWin.getContentSize();
  const top = GOOGLE_AUTH_TOOLBAR_HEIGHT;
  entry.googleView.setBounds({
    x: 0,
    y: top,
    width: Math.max(0, width),
    height: Math.max(0, height - top),
  });
}

// Called when the backend's Google callback lands with google_email. The
// partition that just signed in becomes (or stays) the cookie store for that
// email, and duplicate entries for the same email are removed.
function rememberGoogleAccountOnSuccess(entry, email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!GOOGLE_ACCOUNT_EMAIL_RE.test(normalized)) return;
  const id = entry.activeAccountId || entry.pendingAccountId;
  if (!id) return;
  const accounts = loadGoogleAccounts();
  const duplicates = accounts.filter((item) => item.email === normalized && item.id !== id);
  const next = [
    { id, email: normalized, lastUsedAt: Date.now() },
    ...accounts.filter((item) => item.email !== normalized && item.id !== id),
  ];
  if (!saveGoogleAccounts(next)) return;
  entry.activeAccountId = id;
  entry.pendingAccountId = null;
  for (const duplicate of duplicates) clearGoogleAccountSession(duplicate.id);
}

ipcMain.handle('auth:google-remove-accounts', async (event) => {
  const entry = googleAuthEntries.get(event.sender.id);
  if (!entry || entry.authWin.isDestroyed()) return { ok: false };
  const { response } = await dialog.showMessageBox(entry.authWin, {
    type: 'warning',
    buttons: ['Cancel', 'Remove all'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    title: 'Remove saved Google accounts',
    message: 'Remove all remembered Google accounts on this PC?',
    detail: 'Google will forget every saved account in this window. Each user must sign in with Google again. HRIS data is not changed.',
  });
  if (response !== 1) return { ok: false, cancelled: true };
  await entry.removeAllAccounts();
  return { ok: true };
});

// open=true detaches the Google view so the Saved accounts panel fills the
// window; open=false puts the current Google view back under the toolbar.
ipcMain.handle('auth:google-accounts-view', (event, open) => {
  const entry = googleAuthEntries.get(event.sender.id);
  if (!entry || entry.authWin.isDestroyed()) return { ok: false };
  const next = Boolean(open);
  const wasOpen = Boolean(entry.accountsViewOpen);
  entry.accountsViewOpen = next;
  const view = entry.googleView;
  if (view && !view.webContents.isDestroyed()) {
    try {
      if (next) entry.authWin.contentView.removeChildView(view);
      else if (wasOpen) {
        entry.authWin.contentView.addChildView(view);
        layoutGoogleEntry(entry);
      }
    } catch {}
  }
  return { ok: true };
});

ipcMain.handle('auth:google-accounts-list', (event) => {
  const entry = googleAuthEntries.get(event.sender.id);
  if (!entry) return { accounts: [], activeAccountId: null };
  return entry.listAccounts();
});

ipcMain.handle('auth:google-accounts-use', async (event, id) => {
  const entry = googleAuthEntries.get(event.sender.id);
  if (!entry || typeof id !== 'string') return { ok: false };
  return entry.useAccount(id);
});

ipcMain.handle('auth:google-accounts-use-new', async (event) => {
  const entry = googleAuthEntries.get(event.sender.id);
  if (!entry) return { ok: false };
  return entry.switchToNewAccount();
});

ipcMain.handle('auth:google-accounts-remove', async (event, id) => {
  const entry = googleAuthEntries.get(event.sender.id);
  if (!entry || typeof id !== 'string') return { ok: false };
  return entry.removeAccount(id);
});

ipcMain.handle('auth:google-open', async (_event, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
    throw new Error('Invalid Google sign-in URL.');
  }
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const authWin = new BrowserWindow({
    width: 560,
    height: 768,
    parent,
    modal: false,
    show: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'app-icon.ico'),
    title: 'Sign in with Google',
    backgroundColor: '#202124',
    webPreferences: {
      preload: path.join(__dirname, 'google-auth-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // The sign-in window is a short-lived child of the app. Keep it on screen
  // until Google finishes: minimizing it left a small stray window bar on
  // Windows instead of a normal taskbar entry.
  authWin.on('minimize', () => {
    if (!authWin.isDestroyed()) authWin.restore();
  });

  // The window's own webContents is only the local toolbar page: it never
  // navigates or opens new windows.
  authWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  authWin.webContents.on('will-navigate', (event) => event.preventDefault());
  authWin.loadFile(path.join(__dirname, 'google-auth.html')).catch(() => {});

  const toolbarId = authWin.webContents.id;
  const entry = {
    authWin,
    googleView: null,
    startUrl: url,
    activeAccountId: null,
    pendingAccountId: null,
    accountsViewOpen: false,
  };
  googleAuthEntries.set(toolbarId, entry);

  authWin.on('closed', () => {
    googleAuthEntries.delete(toolbarId);
    const pendingId = entry.pendingAccountId;
    try {
      if (entry.googleView && !entry.googleView.webContents.isDestroyed()) entry.googleView.webContents.close();
    } catch {}
    // A fresh sign-in that never finished leaves no saved account behind.
    if (pendingId) clearGoogleAccountSession(pendingId);
  });

  authWin.on('resize', () => layoutGoogleEntry(entry));
  authWin.on('maximize', () => layoutGoogleEntry(entry));
  authWin.on('unmaximize', () => layoutGoogleEntry(entry));

  const configuredRedirectUris = String(process.env.GOOGLE_REDIRECT_URIS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  const mainOrigin = (() => {
    try { return mainWindow && !mainWindow.isDestroyed() ? new URL(mainWindow.webContents.getURL()).origin : null; } catch { return null; }
  })();
  const doneOrigins = new Set();
  for (const uri of configuredRedirectUris) {
    try { doneOrigins.add(new URL(uri).origin); } catch {}
  }
  // Dev fallback so the Vite dev server flow keeps working out of the box.
  doneOrigins.add('http://localhost:5173');
  doneOrigins.add('http://127.0.0.1:5173');
  if (mainOrigin && /^https?:$/.test(new URL(mainOrigin).protocol || '')) doneOrigins.add(mainOrigin);

  let authFinished = false;
  let authCloseTimer = null;
  const maybeFinish = async (targetUrl) => {
    if (authFinished) return;
    try {
      const parsed = new URL(targetUrl);
      // In packaged builds the frontend may be served from a custom scheme
      // or a loopback origin that isn't in the dev allow-list; a redirect that
      // carries a `google=` status is a strong completion signal regardless of
      // origin, so finish on it too (audit #40).
      const hasGoogleStatus = parsed.searchParams.has('google');
      if (!doneOrigins.has(parsed.origin) && !hasGoogleStatus) return;
      const path = parsed.pathname || '/';
      if (hasGoogleStatus || path === '/' || path === '/dashboard' || path === '/settings/profile-settings') {
        authFinished = true;
        const googleEmail = parsed.searchParams.get('google_email');
        if (googleEmail) rememberGoogleAccountOnSuccess(entry, googleEmail);
        // Move the app's login cookie from this account's partition to the
        // main window's default session; without this the main window showed
        // the login page again after Google sign-in (2026-12-22).
        const viewSession = entry.googleView && !entry.googleView.webContents.isDestroyed()
          ? entry.googleView.webContents.session
          : null;
        if (viewSession) await copyAppCookies(viewSession, session.defaultSession);
        // Keep the verified Google email out of the app's visible URL; the
        // desktop window only needs it to label the saved account.
        const cleanUrl = new URL(targetUrl);
        cleanUrl.searchParams.delete('google_email');
        const mainTargetUrl = cleanUrl.toString();
        if (mainWindow && !mainWindow.isDestroyed()) {
          // Load the redirect URL itself into the main window when it is the
          // same origin as the app. A plain reload kept the old URL, so a
          // callback like `/?google=already_logged_in` arrived without its
          // query and the login page never showed the reason or the
          // "Sign out other device" action; the user just saw the login
          // screen again (auth window test, 2026-12-15).
          let sameOrigin = false;
          try {
            sameOrigin = Boolean(mainOrigin) && new URL(mainOrigin).origin === parsed.origin;
          } catch { sameOrigin = false; }
          try {
            if (sameOrigin) mainWindow.webContents.loadURL(mainTargetUrl).catch(() => {
              try { mainWindow.webContents.reloadIgnoringCache(); } catch { try { mainWindow.reload(); } catch {} }
            });
            else mainWindow.webContents.reloadIgnoringCache();
          } catch { try { mainWindow.reload(); } catch {} }
        }
        authCloseTimer = setTimeout(() => { if (!authWin.isDestroyed()) authWin.close(); }, 400);
      }
    } catch {}
  };

  // Google only accepts localhost redirect URIs for a plain-HTTP web client.
  // The client's server is on a LAN address, so the browser redirect lands on
  // localhost; relay it to the same server origin, where the session cookie
  // and OAuth state live.
  const relayLoopbackToServer = (event, targetUrl) => {
    if (!mainOrigin) return false;
    try {
      const parsed = new URL(targetUrl);
      if (!/^https?:$/.test(parsed.protocol)) return false;
      if (parsed.origin === mainOrigin) return false;
      const host = parsed.hostname;
      if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && host !== '[::1]') return false;
      const server = new URL(mainOrigin);
      const rewritten = `${server.origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
      event.preventDefault();
      setImmediate(() => {
        const current = entry.googleView;
        if (!current || authWin.isDestroyed() || current.webContents.isDestroyed()) return;
        current.webContents.loadURL(rewritten).catch(() => {});
      });
      return true;
    } catch {
      return false;
    }
  };

  entry.mount = async (partition, { loginHint = '' } = {}) => {
    if (authWin.isDestroyed()) return;
    // Every mount starts a new sign-in attempt, so completion can fire again.
    authFinished = false;
    if (authCloseTimer) {
      clearTimeout(authCloseTimer);
      authCloseTimer = null;
    }
    const targetSession = session.fromPartition(partition);
    // Bring the main window's app login cookie into the partition so the
    // server sees the same session (needed for the Link Google flow).
    await copyAppCookies(session.defaultSession, targetSession);
    const previous = entry.googleView;
    entry.googleView = null;
    if (previous) {
      try { authWin.contentView.removeChildView(previous); } catch {}
      try { if (!previous.webContents.isDestroyed()) previous.webContents.close(); } catch {}
    }
    const view = new WebContentsView({
      webPreferences: {
        partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    entry.googleView = view;
    // While the Saved accounts panel is open the view stays detached; the
    // panel is the whole window then. It is added back when the panel closes.
    if (!entry.accountsViewOpen) {
      authWin.contentView.addChildView(view);
      layoutGoogleEntry(entry);
    }

    view.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
      if (typeof targetUrl === 'string' && /^https?:\/\//i.test(targetUrl)) {
        try { shell.openExternal(targetUrl); } catch {}
      }
      return { action: 'deny' };
    });
    view.webContents.on('will-navigate', (event, targetUrl) => {
      relayLoopbackToServer(event, targetUrl);
    });
    view.webContents.on('will-redirect', (event, targetUrl) => {
      if (relayLoopbackToServer(event, targetUrl)) return;
      maybeFinish(targetUrl);
    });
    view.webContents.on('did-navigate', (_e, targetUrl) => maybeFinish(targetUrl));
    view.webContents.on('did-finish-load', async () => {
      if (authWin.isDestroyed() || view.webContents.isDestroyed()) return;
      try {
        const text = await view.webContents.executeJavaScript('document.body ? document.body.innerText : ""');
        let parsed = null;
        try { parsed = JSON.parse(String(text || '').trim()); } catch {}
        if (parsed && typeof parsed === 'object' && (parsed.error || parsed.message)) {
          const msg = String(parsed.error || parsed.message);
          const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:24px;"><h3>Google sign-in could not be completed</h3><p>${msg}</p></body></html>`;
          view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
        }
      } catch {}
    });
    view.webContents.on('did-fail-load', (_e, code, _desc, _failedUrl, isMainFrame) => {
      if (authWin.isDestroyed() || view.webContents.isDestroyed()) return;
      // Ignore aborted navigations (redirects, our own error page load) and
      // sub-frames; only a real failure of the main page is an error.
      if (isMainFrame === false || code === -3) return;
      // Show one short sentence only. Never print the raw Chromium error or the
      // full OAuth URL: they are long enough to look broken in the small window.
      const shortMessage = (() => {
        if (code === -106 || code === -105 || code === -109) return 'No internet connection. Check your connection and try again.';
        if (code === -102 || code === -7) return 'Cannot reach Google. Check your connection and try again.';
        if (code === -118 || code === -324) return 'Google did not respond in time. Please try again.';
        return 'Google sign-in could not be opened. Please try again.';
      })();
      const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:24px;color:#0f172a;"><h3 style="margin:0 0 8px;">Google sign-in could not be opened</h3><p style="margin:0;font-size:15px;line-height:1.5;">${shortMessage}</p></body></html>`;
      view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
    });

    let targetUrl = url;
    try {
      const next = new URL(url);
      if (loginHint) next.searchParams.set('login_hint', loginHint);
      targetUrl = next.toString();
    } catch {}
    // Do not wait for the page to finish loading: switching accounts from the
    // toolbar must return at once. did-fail-load shows the short error page if
    // the navigation fails.
    try {
      view.webContents.loadURL(targetUrl).catch(() => {});
    } catch {}
  };

  entry.listAccounts = () => ({
    accounts: loadGoogleAccounts().map(({ id, email }) => ({ id, email })),
    activeAccountId: entry.activeAccountId,
  });

  entry.switchToNewAccount = async () => {
    const id = newGoogleAccountId();
    entry.activeAccountId = null;
    entry.pendingAccountId = id;
    await entry.mount(googleAccountPartition(id));
    return { ok: true };
  };

  entry.useAccount = async (id) => {
    const account = loadGoogleAccounts().find((item) => item.id === id);
    if (!account) return { ok: false };
    const accounts = loadGoogleAccounts().map((item) => (
      item.id === id ? { ...item, lastUsedAt: Date.now() } : item
    ));
    saveGoogleAccounts(accounts);
    entry.activeAccountId = id;
    entry.pendingAccountId = null;
    await entry.mount(googleAccountPartition(id), { loginHint: account.email });
    return { ok: true };
  };

  entry.removeAccount = async (id) => {
    const accounts = loadGoogleAccounts();
    const target = accounts.find((item) => item.id === id);
    if (!target) return { ok: false };
    if (authWin.isDestroyed()) return { ok: false };
    const { response } = await dialog.showMessageBox(authWin, {
      type: 'warning',
      buttons: ['Cancel', 'Remove account'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: 'Remove saved Google account',
      message: `Remove ${target.email} from this PC?`,
      detail: 'Only this account\'s Google sign-in is removed. Other saved accounts are not changed. HRIS data is not changed.',
    });
    if (response !== 1) return { ok: false, cancelled: true };
    saveGoogleAccounts(loadGoogleAccounts().filter((item) => item.id !== id));
    const wasActive = entry.activeAccountId === id;
    if (wasActive) await entry.switchToNewAccount();
    await clearGoogleAccountSession(id);
    return { ok: true };
  };

  entry.removeAllAccounts = async () => {
    for (const account of loadGoogleAccounts()) await clearGoogleAccountSession(account.id);
    try { await clearGoogleSessionData(session.defaultSession); } catch {}
    if (entry.activeAccountId === null && entry.pendingAccountId) {
      await clearGoogleAccountSession(entry.pendingAccountId);
    }
    saveGoogleAccounts([]);
    await entry.switchToNewAccount();
  };

  await entry.switchToNewAccount();
  return { ok: true };
});

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    const target = mainWindow && !mainWindow.isDestroyed() ? mainWindow : (splashWindow && !splashWindow.isDestroyed() ? splashWindow : null);
    if (target) {
      try {
        if (target.isMinimized()) target.restore();
        target.focus();
      } catch {}
    } else if (!isShuttingDown) {
      runStartupSequence();
    }
  });

  app.whenReady().then(() => {
    // No application menu, so Alt does not reveal Electron's default
    // File/Edit/View/Window bar. Main-window zoom stays on the custom
    // Ctrl+= / Ctrl+- / Ctrl+0 handler in createMainWindow().
    Menu.setApplicationMenu(null);
    try { app.setAsDefaultProtocolClient(PROTOCOL_SCHEME); } catch {}
    // The server lives on a private address (loopback, hotspot, office LAN). A
    // system proxy cannot reach those addresses, so keep them direct. Without
    // this the health check (Node fetch, no proxy) passed but the page load
    // (Chromium, system proxy) hung on client PCs that have a proxy configured.
    try {
      session.defaultSession.setProxy({
        mode: 'system',
        proxyBypassRules: '<local>;localhost;127.0.0.1;10.0.0.0/8;172.16.0.0/12;192.168.0.0/16;169.254.0.0/16',
      }).catch(() => {});
    } catch {}
    runStartupSequence();

    app.on('activate', () => {
      // Desktop-focused app; if user reactivates after full quit, normal launch applies.
      // Avoid restarting during intentional shutdown.
      if (isShuttingDown) return;
      if (BrowserWindow.getAllWindows().length === 0) {
        runStartupSequence();
      }
    });
  });
}

app.on('before-quit', () => {
  if (appQuitting) return;
  appQuitting = true;
  isShuttingDown = true;
  startupCancelled = true;
  // Best-effort cleanup; stopBackendProcess is idempotent.
  stopBackendProcess();
});

app.on('will-quit', () => {
  isShuttingDown = true;
  startupCancelled = true;
  stopBackendProcess();
});

app.on('window-all-closed', () => {
  // Fully exit on all platforms for this desktop app behavior (no tray/background).
  if (!isShuttingDown) requestAppShutdown();
  else if (process.platform !== 'darwin') {
    // Ensure quit proceeds if already shutting down.
    try { app.quit(); } catch {}
  }
});

app.on('quit', () => {
  stopBackendProcess();
});
