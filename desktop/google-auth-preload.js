const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('googleAuthAPI', {
  removeSavedAccounts: () => ipcRenderer.invoke('auth:google-remove-accounts'),
  listAccounts: () => ipcRenderer.invoke('auth:google-accounts-list'),
  useAccount: (id) => ipcRenderer.invoke('auth:google-accounts-use', String(id || '')),
  useNewAccount: () => ipcRenderer.invoke('auth:google-accounts-use-new'),
  removeAccount: (id) => ipcRenderer.invoke('auth:google-accounts-remove', String(id || '')),
  setAccountsView: (open) => ipcRenderer.invoke('auth:google-accounts-view', Boolean(open)),
});
