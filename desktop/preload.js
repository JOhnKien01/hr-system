
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isElectron: true,
  // In client mode, points at the remote HRIS server the frontend should talk to.
  serverUrl: (() => {
    try { return ipcRenderer.sendSync('hris:getServerUrl'); } catch { return null; }
  })(),
  appReady: () => ipcRenderer.send('app:ready'),
  openGoogleAuth: (url) => ipcRenderer.invoke('auth:google-open', url),
});
