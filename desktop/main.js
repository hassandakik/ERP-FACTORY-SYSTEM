const { app, BrowserWindow, Menu, net, session, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const { createCloudWatch } = require('./offline/cloudWatch');
const { decisionRefused, reviewHeldEntries, titleNote } = require('./offline/heldEntries');
const { createLocalMode } = require('./offline/localMode');
const { createOfficeMode } = require('./offline/officeMode');
const { createSetupWindows } = require('./offline/setupWindows');
const { buildApplicationMenu } = require('./mainMenu');
const { createUpdates, loadUpdater } = require('./updates');

const APP_URL = 'https://www.hmdinternationalgroup.com';
const APP_NAME = 'ERP Warehouse';
const ICON_PATH = path.join(__dirname, 'icons', 'icon.ico');

// Keep the original profile and offline PostgreSQL cluster across the display-name change.
if (process.platform === 'win32' && app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const previous = path.join(app.getPath('appData'), 'HMD ERP + FACTORY SYSTEM');
  if (require('node:fs').existsSync(previous)) app.setPath('userData', previous);
}

let mainWindow = null;

// Full offline mode: the PC's local copy (off unless enabled in offline-pc.json).
const localMode = createLocalMode({
  cloudUrl: APP_URL,
  onStatus: (event) => {
    if (event.event === 'login') setupWindows.connected(event);
    if (event.event === 'status') updateTitle();
    if (event.event === 'ready') {
      leaveOfflinePage();
      office.openShare();
    }
    if (event.event === 'decision' && !event.ok && mainWindow) dialog.showMessageBox(mainWindow, decisionRefused(event));
  },
});

// The office main PC: this PC letting the others in, or working in the main PC's copy.
const office = createOfficeMode({
  localMode,
  setVerifier: (verify) => session.defaultSession.setCertificateVerifyProc(verify),
});

const setupWindows = createSetupWindows({
  BrowserWindow,
  ipcMain,
  getMainWindow: () => mainWindow,
  localMode,
  office,
  onPaired: () => {
    buildMenu();
    // Signing in there once, with internet, is what makes it work without.
    if (mainWindow) mainWindow.loadURL(office.client.url());
  },
});

const cloudWatch = createCloudWatch({
  cloudUrl: APP_URL,
  copy: office.copy,
  getMainWindow: () => mainWindow,
  dialog,
  probe: (url) => net.fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8_000) }),
});

const updates = createUpdates({ app, updater: loadUpdater({ app }), localMode,
  dialog: {
    showMessageBox: (...args) => dialog.showMessageBox(...args),
    askUpdate: (parent, info) => require('./setup/window').askUpdate(parent, info, app.getVersion()),
  },
  getMainWindow: () => mainWindow });

/** Opened without internet: leave the No Connection page once a copy is up. */
function leaveOfflinePage() {
  if (!office.copy.ready()) return;
  if (mainWindow && mainWindow.webContents.getURL().endsWith('/offline.html')) mainWindow.loadURL(office.copy.url());
  cloudWatch.copyReady();
}

function updateTitle() {
  if (!mainWindow) return;
  const onCopy = office.copy.isCopyUrl(mainWindow.webContents.getURL());
  if (onCopy && !localMode.isLocalUrl(mainWindow.webContents.getURL())) return mainWindow.setTitle(`${APP_NAME} — office main PC`);
  const note = titleNote({ status: localMode.status(), onCopy, entries: localMode.entries });
  mainWindow.setTitle(note ? `${APP_NAME} — ${note}` : APP_NAME);
}

function createWindow() {
  const isDev = process.argv.includes('--dev');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: APP_NAME,
    icon: ICON_PATH,
    show: false,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.loadURL(APP_URL);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
    if (errorCode === -3) return;
    // An embedded frame that fails to load must not replace the running
    // application with the offline page; only a failed top-level load does.
    if (isMainFrame === false) return;
    // The cloud cannot be reached: open the office's or this PC's own copy when one is ready.
    if (office.copy.ready() && !office.copy.isCopyUrl(_validatedURL)) {
      mainWindow.loadURL(office.copy.url());
      return;
    }
    mainWindow.loadFile(path.join(__dirname, 'offline.html'));
    console.error('Page failed to load:', errorCode, errorDescription);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return { action: 'deny' };
    }
    // Compare full origins: a prefix check would also allow look-alike hosts
    // such as https://www.hmdinternationalgroup.com.example.net.
    if (parsed.origin === new URL(APP_URL).origin || office.copy.isCopyUrl(url)) {
      return { action: 'allow' };
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('page-title-updated', (event) => {
    event.preventDefault();
    updateTitle();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (isDev) {
    mainWindow.webContents.openDevTools();
  }

  buildMenu();
}

function buildMenu() {
  buildApplicationMenu({
    app,
    Menu,
    dialog,
    shell,
    getMainWindow: () => mainWindow,
    localMode,
    office,
    ...setupWindows,
    rebuildMenu: buildMenu,
    reviewHeldEntries: () => reviewHeldEntries({ dialog, getMainWindow: () => mainWindow, localMode }),
    updates,
    APP_URL,
    ICON_PATH,
  });
}

app.setName(APP_NAME);

app.whenReady().then(() => {
  cloudWatch.start(app);
  updates.start();
  createWindow();
  office.start(leaveOfflinePage);
  localMode.start().catch((error) => console.error('Offline copy failed to start:', error && error.message));
});

app.on('window-all-closed', () => {
  app.quit();
});

let localModeStopped = false;
app.on('before-quit', (event) => {
  if (!localMode.enabled || localModeStopped) return;
  // Wait for the local server and database to close, then quit.
  event.preventDefault();
  localModeStopped = true;
  office.closeShare();
  localMode.stop().finally(() => app.quit());
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, navigationUrl) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(navigationUrl);
    } catch {
      event.preventDefault();
      return;
    }
    const allowedHosts = ['www.hmdinternationalgroup.com', 'hmdinternationalgroup.com'];
    if (!allowedHosts.includes(parsedUrl.hostname) && !office.copy.isCopyUrl(navigationUrl)) {
      event.preventDefault();
      if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
        shell.openExternal(navigationUrl);
      }
    }
  });
});
