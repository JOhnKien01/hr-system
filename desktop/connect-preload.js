const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('connectAPI', {
  submit: (url) => ipcRenderer.send('connect:submit', url),
  cancel: () => ipcRenderer.send('connect:cancel'),
});