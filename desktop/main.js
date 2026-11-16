const { app, BrowserWindow, ipcMain, screen } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');

const isDev = !app.isPackaged;

const MIN_WINDOW_WIDTH = 1024;
const MIN_WINDOW_HEIGHT = 700;
const INITIAL_WINDOW_RATIO = 0.85;

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;

const BACKEND_PORT = Number(process.env.BACKEND_PORT || process.env.PORT || 5000);
const BACKEND_HOST = '127.0.0.1';
const BACKEND_HEALTH_PATH = '/api/health';
const FRONTEND_DEV_URL = 'http://localhost:5173';
const BACKEND_READY_TIMEOUT_MS = 60000;
const BACKEND_POLL_MS = 500;
const FRONTEND_READY_TIMEOUT_MS = 60000;
const SPLASH_FADE_MS = 220;

let splashWindow = null;
let mainWindow = null;
let backendProcess = null;
let backendStartedByApp = false;
let startupInProgress = false;
let appQuitting = false;
let lastSplashStatus = null;
let splashReady = false;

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
  if (!splashWindow || splashWindow.isDestroyed() || !splashReady) return;
  splashWindow.webContents.send('splash:status', lastSplashStatus);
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
  const wallpaper = resolveAssetPath(
    path.join(appPath, 'frontend', 'public', 'wallpaper.png'),
    path.join(appPath, 'frontend', 'dist', 'wallpaper.png'),
    path.join(__dirname, '..', 'frontend', 'public', 'wallpaper.png'),
    path.join(__dirname, '..', 'frontend', 'dist', 'wallpaper.png'),
  );
  const logo = resolveAssetPath(
    path.join(appPath, 'frontend', 'public', 'Dotr_logo.png'),
    path.join(appPath, 'frontend', 'dist', 'Dotr_logo.png'),
    path.join(appPath, 'frontend', 'src', 'assets', 'Dotr_logo.png'),
    path.join(__dirname, '..', 'frontend', 'public', 'Dotr_logo.png'),
    path.join(__dirname, '..', 'frontend', 'dist', 'Dotr_logo.png'),
    path.join(__dirname, '..', 'frontend', 'src', 'assets', 'Dotr_logo.png'),
  );
  return {
    wallpaper: wallpaper ? pathToFileURL(wallpaper).href : '',
    logo: logo ? pathToFileURL(logo).href : '',
  };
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
    icon: path.join(__dirname, 'assets', 'app-icon256.ico'),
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
    if (lastSplashStatus) {
      splashWindow && !splashWindow.isDestroyed() && splashWindow.webContents.send('splash:status', lastSplashStatus);
    }
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
    splashReady = false;
  });

  splashWindow.loadFile(path.join(__dirname, 'splash', 'index.html'), { search: params.toString() });
  return splashWindow;
}

function closeSplashWindow() {
  if (!splashWindow || splashWindow.isDestroyed()) {
    splashWindow = null;
    splashReady = false;
    return;
  }
  const win = splashWindow;
  splashWindow = null;
  splashReady = false;
  try {
    win.close();
  } catch {
    // ignore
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
  if (!backendProcess || !backendStartedByApp) return Promise.resolve();
  const proc = backendProcess;
  backendProcess = null;
  backendStartedByApp = false;
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    try {
      proc.once('exit', finish);
      proc.kill();
    } catch {
      finish();
      return;
    }
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      finish();
    }, 4000);
  });
}

async function ensureBackendStartedOrReady(statusCb) {
  statusCb({ message: 'Connecting to workspace…' });
  if (await isBackendReady()) return { ok: true, started: false };

  if (backendProcess && backendStartedByApp) {
    statusCb({ message: 'Starting backend server…' });
    const ready = await waitForBackendReady();
    return ready ? { ok: true, started: true } : { ok: false, reason: 'Backend did not become ready in time.' };
  }

  // Give an externally managed backend (e.g. dev tooling) time to become ready
  // before spawning another instance.
  statusCb({ message: 'Starting backend server…' });
  const readySoon = await waitForBackendReady(8000);
  if (readySoon) return { ok: true, started: false };

  const entry = resolveBackendEntry();
  if (!entry) {
    const ready = await waitForBackendReady(BACKEND_READY_TIMEOUT_MS - 8000);
    if (ready) return { ok: true, started: false };
    return { ok: false, reason: 'Local server could not be started. Backend entry was not found.' };
  }

  statusCb({ message: 'Starting backend server…' });
  try {
    backendProcess = spawn(process.execPath, [entry], {
      cwd: path.dirname(entry),
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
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
  const ready = await waitForBackendReady(BACKEND_READY_TIMEOUT_MS, () => exitedEarly);
  try { backendProcess && backendProcess.off('exit', onExit); } catch {}

  if (ready) return { ok: true, started: backendStartedByApp };
  if (exitedEarly) {
    // Another process may already own the backend port (e.g. started by dev tooling).
    backendStartedByApp = false;
    backendProcess = null;
    const readyAfterExit = await waitForBackendReady(15000);
    if (readyAfterExit) return { ok: true, started: false };
    return { ok: false, reason: `Local server stopped unexpectedly${exitCode != null ? ` (code ${exitCode})` : ''}. Check database connectivity and try again.` };
  }
  return { ok: false, reason: 'Local server did not respond in time. Check database connectivity and try again.' };
}

async function waitForFrontendDevServer(timeoutMs = FRONTEND_READY_TIMEOUT_MS) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await httpGetOk(FRONTEND_DEV_URL, 2000)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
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
    icon: path.join(__dirname, 'assets', 'app-icon256.ico'),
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

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  return mainWindow;
}

async function loadFrontendIntoMain(statusCb) {
  const win = createMainWindow();
  statusCb({ message: 'Loading user interface…' });

  if (isDev) {
    const devReady = await waitForFrontendDevServer();
    if (!devReady) {
      return { ok: false, reason: 'Frontend development server is not available.' };
    }
  } else {
    const prodPath = getFrontendProdPath();
    if (!prodPath) {
      return { ok: false, reason: 'Application files could not be found.' };
    }
  }

  return new Promise((resolve) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, reason: 'Application took too long to load.' });
    }, 60000);

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };

    win.webContents.once('did-finish-load', () => finish({ ok: true }));
    win.webContents.once('did-fail-load', (_e, _code, desc) => {
      finish({ ok: false, reason: `Failed to load application${desc ? `: ${desc}` : ''}.` });
    });

    if (isDev) {
      win.loadURL(FRONTEND_DEV_URL).catch((err) => finish({ ok: false, reason: err?.message || 'Failed to load application.' }));
    } else {
      const prodPath = getFrontendProdPath();
      win.loadFile(prodPath).catch((err) => finish({ ok: false, reason: err?.message || 'Failed to load application.' }));
    }
  });
}

async function transitionToMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  // Ensure main window is shown only after frontend finished loading.
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  // Smooth handoff: brief overlap avoided by closing splash after main is shown.
  setTimeout(() => closeSplashWindow(), SPLASH_FADE_MS);
}

async function runStartupSequence() {
  if (startupInProgress) return;
  startupInProgress = true;
  try {
    createSplashWindow();
    sendSplashStatus({ message: 'Initializing application…' });

    const backend = await ensureBackendStartedOrReady((p) => sendSplashStatus(p));
    if (!backend.ok) {
      sendSplashStatus({ message: backend.reason || 'Startup failed.', error: true });
      if (backendStartedByApp) await stopBackendProcess();
      return;
    }

    sendSplashStatus({ message: 'Preparing workspace…' });
    const frontend = await loadFrontendIntoMain((p) => sendSplashStatus(p));
    if (!frontend.ok) {
      sendSplashStatus({ message: frontend.reason || 'Startup failed.', error: true });
      if (backendStartedByApp) await stopBackendProcess();
      return;
    }

    await transitionToMainWindow();
  } finally {
    startupInProgress = false;
  }
}

ipcMain.handle('splash:retry', async () => {
  if (startupInProgress) return { ok: false, busy: true };
  // Clean up any previous failed startup resources/processes started by app.
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.destroy(); } catch {}
    mainWindow = null;
  }
  if (backendStartedByApp) await stopBackendProcess();
  setTimeout(() => { runStartupSequence(); }, 50);
  return { ok: true };
});

app.whenReady().then(() => {
  runStartupSequence();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      runStartupSequence();
    }
  });
});

app.on('before-quit', () => {
  appQuitting = true;
});

app.on('window-all-closed', () => {
  if (appQuitting) {
    if (backendStartedByApp) stopBackendProcess();
    if (process.platform !== 'darwin') app.quit();
    return;
  }
  // Keep backend alive only if it was managed for this run and app not quitting;
  // on non-macOS, closing all windows should quit the desktop app.
  if (process.platform !== 'darwin') {
    const stop = backendStartedByApp ? stopBackendProcess() : Promise.resolve();
    stop.finally(() => app.quit());
  }
});

app.on('quit', () => {
  if (backendStartedByApp) stopBackendProcess();
});
