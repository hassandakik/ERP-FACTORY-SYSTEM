const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('offlinePc', {
  connect: (username, password) => ipcRenderer.invoke('offline-pc:connect', { username, password }),
  pair: (address, code) => ipcRenderer.invoke('offline-pc:pair', { address, code }),
});
