
const { app, BrowserWindow, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const isDev = !app.isPackaged;

const MIN_WINDOW_WIDTH = 1024;
const MIN_WINDOW_HEIGHT = 700;
const INITIAL_WINDOW_RATIO = 0.85;

// Remembered zoom (mirrors browser default 100% on first launch).
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2;

function getZoomStatePath() {
  return path.join(app.getPath('userData'), 'zoom.json');
}

function loadZoom() {
  try {
    const { zoom } = JSON.parse(fs.readFileSync(getZoomStatePath(), 'utf8'));
    return typeof zoom === 'number' && zoom >= MIN_ZOOM && zoom <= MAX_ZOOM ? zoom : null;
  } catch {
    return null; // first launch (or unreadable file) -> auto-fit below
  }
}

function saveZoom(zoom) {
  try {
    fs.writeFileSync(getZoomStatePath(), JSON.stringify({ zoom }));
  } catch {
    // zoom persistence is best-effort; never block the app over it
  }
}

function getWindowBounds() {
  const { workAreaSize, scaleFactor } = screen.getPrimaryDisplay();

  // workAreaSize is reported in physical pixels; convert to logical
  // (DIP) pixels so the window honors Windows display scaling (125%/150%).
  const workAreaWidth = workAreaSize.width / scaleFactor;
  const workAreaHeight = workAreaSize.height / scaleFactor;

  const width = Math.min(
    Math.max(MIN_WINDOW_WIDTH, Math.round(workAreaWidth * INITIAL_WINDOW_RATIO)),
    Math.max(MIN_WINDOW_WIDTH, workAreaWidth)
  );
  const height = Math.min(
    Math.max(MIN_WINDOW_HEIGHT, Math.round(workAreaHeight * INITIAL_WINDOW_RATIO)),
    Math.max(MIN_WINDOW_HEIGHT, workAreaHeight)
  );

  return { width, height };
}

function createWindow() {
  const { width, height } = getWindowBounds();

  const mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    center: true,
    show: false,
    icon: path.join(__dirname, 'assets/app-icon256.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });


  // Saved zoom wins; first launch starts at 100% like a browser.
  const savedZoom = loadZoom();
  const zoomFactor = savedZoom ?? 1;

  mainWindow.once('ready-to-show', () => {
    mainWindow.webContents.setZoomFactor(zoomFactor);
    mainWindow.maximize();
  });

  // The default menu's zoom-in accelerator only matches the "+" glyph, so
  // Ctrl+= (the un-shifted Plus key) never zooms in. Handle all zoom keys here.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !input.control || input.alt || input.meta) return;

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
    saveZoom(factor); // re-applied automatically on the next launch
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(
      path.join(__dirname, '../frontend/dist/index.html')
    );
  }
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
