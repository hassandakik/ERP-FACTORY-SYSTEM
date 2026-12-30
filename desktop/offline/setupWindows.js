// The two small windows of the offline copy: giving the copy to another
// account (Change the account of this copy…) and pairing with the office main PC.
const path = require('path');

const CONNECT_TIMEOUT_MS = 60_000;

function createSetupWindows({ BrowserWindow, ipcMain, getMainWindow, localMode, office, onPaired }) {
  const open = { connect: null, pair: null };
  let pendingConnect = null;

  function show(name, title, page) {
    if (open[name]) return open[name].focus();
    const window = new BrowserWindow({
      width: 420,
      height: 500,
      parent: getMainWindow() || undefined,
      title,
      backgroundColor: '#0f172a',
      webPreferences: {
        preload: path.join(__dirname, 'connectPreload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    open[name] = window;
    window.setMenu(null);
    window.loadFile(page);
    window.on('closed', () => {
      open[name] = null;
    });
  }

  const from = (event, name) => open[name] && event.sender === open[name].webContents;
  const text = (value) => typeof value === 'string' && value.length > 0;

  ipcMain.handle('offline-pc:connect', (event, { username, password } = {}) => {
    if (!from(event, 'connect') || !text(username) || !text(password)) return { ok: false };
    if (!localMode.connect(username, password)) return { ok: false };
    return new Promise((resolve) => {
      pendingConnect = resolve;
      setTimeout(() => {
        if (pendingConnect !== resolve) return;
        pendingConnect = null;
        resolve({ ok: false });
      }, CONNECT_TIMEOUT_MS);
    });
  });

  ipcMain.handle('offline-pc:pair', async (event, { address, code } = {}) => {
    if (!from(event, 'pair') || !text(address) || !text(code)) return 'address';
    const outcome = await office.pair(address, code);
    if (outcome === 'ok') onPaired();
    return outcome;
  });

  return {
    openConnectWindow: () => show('connect', 'Change the account of this copy', path.join(__dirname, 'connect.html')),
    openPairWindow: () => show('pair', 'Use the office main PC', path.join(__dirname, 'officePair.html')),
    /** The sync process answered a sign-in. */
    connected(event) {
      if (pendingConnect) pendingConnect(event);
      pendingConnect = null;
    },
  };
}

module.exports = { createSetupWindows };
