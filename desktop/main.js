const { app, BrowserWindow, Menu, WebContentsView, net, session, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const { createCloudWatch } = require('./offline/cloudWatch');
const { createFrame } = require('./frame/frame');
const { decisionRefused, heldCount, reviewHeldEntries, waitingCount } = require('./offline/heldEntries');
const { createLocalMode } = require('./offline/localMode');
const { createOfficeMode } = require('./offline/officeMode');
const { createSetupWindows } = require('./offline/setupWindows');
const { barStatus, showOfflineStatus } = require('./offline/statusText');
const { watchSignIn } = require('./offline/signInWatch');
const { buildApplicationMenu, openMenu } = require('./mainMenu');
const { createUpdates, loadUpdater } = require('./updates');

const APP_URL = 'https://www.hmdinternationalgroup.com';
const APP_NAME = 'ERP Warehouse';
const ICON_PATH = path.join(__dirname, 'icons', 'icon.ico');

// Keep the original profile and offline PostgreSQL cluster across the display-name change.
if (process.platform === 'win32' && app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const previous = path.join(app.getPath('appData'), 'HMD ERP + FACTORY SYSTEM');
  if (require('node:fs').existsSync(previous)) app.setPath('userData', previous);
}

// The window with its top bar, the ERP page in it, and `show` for the bar (frame/frame.js).
let frame = null;
const getMainWindow = () => frame && frame.window;
const getPage = () => frame && frame.page;

// Full offline mode: the PC's local copy (on unless turned off in the menu).
const localMode = createLocalMode({
  cloudUrl: APP_URL,
  onStatus: (event) => {
    if (event.event === 'login') setupWindows.connected(event);
    if (event.event === 'status' || event.event === 'progress' || event.event === 'error') showStatus();
    if (event.event === 'ready') {
      copyReady();
      office.openShare();
    }
    if (event.event === 'decision' && !event.ok && frame) dialog.showMessageBox(frame.window, decisionRefused(event));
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
  getMainWindow,
  localMode,
  office,
  onPaired: () => {
    buildMenu();
    // Signing in there once, with internet, is what makes it work without.
    cloudWatch.visit(office.client.url());
  },
});

async function askToMove() {
  const { response } = await dialog.showMessageBox(getMainWindow(), {
    type: 'question',
    title: 'No internet',
    message: 'The internet is down. Continue in the offline copy?',
    detail:
      'Anything not yet saved on this page will be lost. What you save in the offline copy goes to the cloud by itself when the internet is back.',
    buttons: ['Continue offline', 'Stay on this page'],
    defaultId: 1,
    cancelId: 1,
  });
  return response === 0;
}

const cloudWatch = createCloudWatch({
  cloudUrl: APP_URL,
  copy: office.copy,
  page: getPage,
  unsent: () => waitingCount(localMode.status()),
  syncNow: () => localMode.syncNow(),
  askToMove,
  probe: (url) => net.fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8_000) }),
  onChange: showStatus,
});

const updates = createUpdates({ app, updater: loadUpdater({ app }), localMode,
  dialog: {
    showMessageBox: (...args) => dialog.showMessageBox(...args),
    askUpdate: (parent, info) => require('./setup/window').askUpdate(parent, info, app.getVersion()),
  },
  getMainWindow });

function copyReady() {
  if (office.copy.ready()) cloudWatch.copyReady();
}

/** The top bar: how far the offline copy is, or that the window works in one. */
function showStatus() {
  if (!frame) return;
  const url = frame.page.getURL();
  const onCopy = office.copy.isCopyUrl(url);
  const onOffice = onCopy && !localMode.isLocalUrl(url);
  frame.show({ status: barStatus({ localMode, online: cloudWatch.online(), onCopy, onOffice }) });
}

/** What a click in the top bar does. */
function onBarAction(action) {
  if (action === 'menu') return openMenu(menuContext());
  if (action === 'reload') return getPage()?.reload();
  if (heldCount(localMode.status())) return reviewHeld();
  if (localMode.enabled) return showOfflineStatus({ dialog, localMode, getMainWindow });
}

const reviewHeld = () => reviewHeldEntries({ dialog, getMainWindow, localMode });

/**
 * Opens the ERP. When the offline copy has no sign-in yet, it opens on the
 * sign-in page once, so that signing in there signs the copy in as well.
 */
async function openCloud() {
  if (localMode.enabled && net.isOnline() && localMode.takeSignInRequest()) {
    await session.defaultSession.clearStorageData({ origin: APP_URL, storages: ['cookies'] }).catch(() => undefined);
  }
  getPage()?.loadURL(APP_URL);
}

function createWindow() {
  const isDev = process.argv.includes('--dev');

  const opened = createFrame({
    BrowserWindow,
    WebContentsView,
    ipcMain,
    title: APP_NAME,
    icon: ICON_PATH,
    pagePreload: path.join(__dirname, 'preload.js'),
    onAction: onBarAction,
  });
  frame = opened;
  const { window, page } = opened;
  cloudWatch.watch(page);
  page.on('did-navigate', showStatus);

  openCloud();

  window.once('ready-to-show', () => {
    window.show();
    window.focus();
  });

  page.on('did-fail-load', (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
    if (errorCode === -3) return;
    // An embedded frame that fails to load must not replace the running
    // application with the offline page; only a failed top-level load does.
    if (isMainFrame === false) return;
    // The cloud cannot be reached: open the office's or this PC's own copy when one is ready.
    cloudWatch.unreachable();
    if (office.copy.ready() && !office.copy.isCopyUrl(_validatedURL)) {
      page.loadURL(office.copy.url());
      return;
    }
    page.loadFile(path.join(__dirname, 'offline.html'));
    console.error('Page failed to load:', errorCode, errorDescription);
  });

  page.setWindowOpenHandler(({ url }) => {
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

  window.on('closed', () => {
    if (frame === opened) frame = null;
  });

  if (isDev) {
    page.openDevTools();
  }

  buildMenu();
}

const menuContext = () => ({
  app,
  Menu,
  dialog,
  shell,
  getMainWindow,
  getPage,
  localMode,
  office,
  ...setupWindows,
  visitOffice: () => cloudWatch.visit(office.client.url()),
  rebuildMenu: buildMenu,
  reviewHeldEntries: reviewHeld,
  updates,
  APP_URL,
  ICON_PATH,
});

function buildMenu() {
  buildApplicationMenu(menuContext());
}

app.setName(APP_NAME);

app.whenReady().then(() => {
  cloudWatch.start();
  // "Synced 2 min ago" moves on without an event.
  setInterval(showStatus, 20_000);
  if (localMode.enabled) {
    watchSignIn({
      webRequest: session.defaultSession.webRequest,
      cloudUrl: APP_URL,
      onSignIn: ({ username, password }) => localMode.signIn(username, password),
    });
  }
  updates.start();
  createWindow();
  office.start(copyReady);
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
