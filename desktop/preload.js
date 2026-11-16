
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAPI', {
  isElectron: true,
  appReady: () => ipcRenderer.send('app:ready'),
});
