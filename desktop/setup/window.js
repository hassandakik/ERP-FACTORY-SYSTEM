const path = require("node:path");
function createPanel(parent, handlers) {
  const { BrowserWindow, ipcMain, screen } = require("electron");
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const w = Math.min(1020, width, Math.floor(height * 1.5));
  const win = new BrowserWindow({
    width: w,
    height: Math.floor(w / 1.5),
    frame: false,
    show: false,
    parent,
    modal: !!parent,
    title: "DAKZO Systems",
    backgroundColor: "#0f172a",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const channels = [];
  for (const [name, handler] of Object.entries(handlers)) {
    const channel = "dakzo:" + name;
    channels.push(channel);
    ipcMain.handle(channel, (event, value) => {
      if (event.senderFrame !== win.webContents.mainFrame) throw Error("Invalid sender");
      if (value === "minimize" && name === "command") return win.minimize();
      return handler(value, win);
    });
  }
  win.on("closed", () => channels.forEach((channel) => ipcMain.removeHandler(channel)));
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.once("ready-to-show", () => win.show());
  win.loadFile(path.join(process.resourcesPath, "windows", "index.html")).catch(() => win.close());
  return win;
}
function askUpdate(parent, info, version) {
  const notes =
    typeof info.releaseNotes === "string" ? info.releaseNotes.split(/\r?\n/).filter(Boolean).slice(0, 5) : [];
  if (!notes.length)
    notes.push("The latest ERP + Factory update has downloaded.", "It will also install when you close the app.");
  return new Promise((resolve) => {
    let response = 1;
    const win = createPanel(parent, {
      init: () => ({ installed: version, version: info.version, notes }),
      command(action, panel) {
        if (action === "restart") response = 0;
        panel.close();
      },
    });
    win.on("closed", () => resolve({ response }));
  });
}
module.exports = { createPanel, askUpdate };
