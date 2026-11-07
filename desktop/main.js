
const { app, BrowserWindow, screen } = require('electron');
const path = require('node:path');

const isDev = !app.isPackaged;

const MIN_WINDOW_WIDTH = 1024;
const MIN_WINDOW_HEIGHT = 700;
const INITIAL_WINDOW_RATIO = 0.85;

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


  mainWindow.once('ready-to-show', () => {
    // Browser-equivalent 100% zoom; no CSS/zoom hacks needed.
    mainWindow.webContents.setZoomFactor(1);
    mainWindow.maximize();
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
