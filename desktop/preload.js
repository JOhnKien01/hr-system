
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isElectron: true,
  // In client mode, points at the remote HRIS server the frontend should talk to.
  serverUrl: (() => {
    try { return ipcRenderer.sendSync('hris:getServerUrl'); } catch { return null; }
  })(),
  appReady: () => ipcRenderer.send('app:ready'),
  getVersion: () => ipcRenderer.invoke('app:version'),
  getConnectionInfo: () => ipcRenderer.invoke('hris:connectionInfo'),
  testConnection: () => ipcRenderer.invoke('hris:connectionTest'),
  openGoogleAuth: (url) => ipcRenderer.invoke('auth:google-open', url),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  getUpdateSpace: (downloadSize) => ipcRenderer.invoke('updates:space', downloadSize),
  downloadUpdate: (url, name, digest, token) => ipcRenderer.invoke('updates:download', url, name, digest, token),
  cancelDownload: (token) => ipcRenderer.invoke('updates:cancel', token),
  installUpdate: (filePath) => ipcRenderer.invoke('updates:install', filePath),
  onUpdateProgress: (callback) => {
    const handler = (_event, payload) => { try { callback(payload); } catch {} };
    ipcRenderer.on('updates:progress', handler);
    return () => ipcRenderer.removeListener('updates:progress', handler);
  },
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
});
