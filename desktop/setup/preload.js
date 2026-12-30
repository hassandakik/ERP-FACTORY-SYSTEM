const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("dakzo", {
  init: () => ipcRenderer.invoke("dakzo:init"),
  command: (action) => ipcRenderer.invoke("dakzo:command", action),
  browse: (scope) => ipcRenderer.invoke("dakzo:browse", scope),
  run: (options) => ipcRenderer.invoke("dakzo:run", options),
  progress: (callback) => ipcRenderer.on("dakzo:progress", (_, data) => callback(data)),
});
