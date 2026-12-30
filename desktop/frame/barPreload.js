const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('frame', {
  act: (action) => ipcRenderer.send('frame:action', action),
  onShow: (listener) => {
    ipcRenderer.on('frame:show', (_event, shown) => listener(shown));
    ipcRenderer.send('frame:ready');
  },
});
