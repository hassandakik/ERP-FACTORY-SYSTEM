const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  version: process.env.npm_package_version || '1.0.0',
});

// The offline copy is served by this PC or the office main PC, so its pages do
// not need the internet. Windows without a network reports "offline", which would pause
// every load and save on them. The cloud's own pages keep the real answer.
if (location.hostname && !/(^|\.)hmdinternationalgroup\.com$/.test(location.hostname)) {
  contextBridge.executeInMainWorld({
    func: () => {
      Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => true });
      window.addEventListener('offline', (event) => event.stopImmediatePropagation(), true);
    },
  });
}
