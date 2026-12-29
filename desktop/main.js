const { app, BrowserWindow, Menu, net, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const { createCloudWatch } = require('./offline/cloudWatch');
const { createLocalMode } = require('./offline/localMode');
const { buildApplicationMenu } = require('./mainMenu');
const { createUpdates, loadUpdater } = require('./updates');

const APP_URL = 'https://www.hmdinternationalgroup.com';
const APP_NAME = 'ERP Warehouse';
const ICON_PATH = path.join(__dirname, 'icons', 'icon.ico');

let mainWindow = null;
let connectWindow = null;
let pendingConnect = null;

// Full offline mode: the PC's local copy (off unless enabled in offline-pc.json).
const localMode = createLocalMode({
  cloudUrl: APP_URL,
  onStatus: (event) => {
    if (event.event === 'login' && pendingConnect) {
      pendingConnect(event);
      pendingConnect = null;
    }
    if (event.event === 'status') updateTitle();
    if (event.event === 'ready') leaveOfflinePage();
    if (event.event === 'decision' && !event.ok && mainWindow) {
      dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Held entry',
        message: 'The cloud refused that decision.',
        detail:
          event.code === 'OFFLINE_BROWSER_OVERRIDE_NOT_ALLOWED'
            ? 'Only an Admin or Developer can approve a held entry. Connect this PC as one, then try again.'
            : String(event.code || 'Try again when the internet is up.'),
      });
    }
  },
});

const cloudWatch = createCloudWatch({
  cloudUrl: APP_URL,
  localMode,
  getMainWindow: () => mainWindow,
  dialog,
  probe: (url) => net.fetch(url, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8_000) }),
});

const updates = createUpdates({ app, updater: loadUpdater({ app }), localMode, dialog, getMainWindow: () => mainWindow });

/** Opened without internet: leave the No Connection page once the copy is up. */
function leaveOfflinePage() {
  if (mainWindow && mainWindow.webContents.getURL().endsWith('/offline.html')) mainWindow.loadURL(localMode.localUrl);
  cloudWatch.copyReady();
}

function updateTitle() {
  if (!mainWindow) return;
  const status = localMode.status();
  const onLocal = localMode.isLocalUrl(mainWindow.webContents.getURL());
  const waiting = (status?.outbox || []).filter((o) => ['capturing', 'pending', 'waiting'].includes(o.status));
  const held = (status?.conflicts || []).length;
  if (!onLocal && !status?.freshness?.warn && !waiting.length && !held) return mainWindow.setTitle(APP_NAME);
  const hours = status?.freshness?.hours;
  const age = hours == null ? 'never synced' : `last sync ${Math.floor(hours)}h ago`;
  const queue = [
    waiting.length ? `${waiting.reduce((n, o) => n + o.count, 0)} entries to send` : '',
    held ? `${held} held for review` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const mode = onLocal ? (localMode.entries ? 'offline copy, ' : 'offline copy (read-only), ') : '';
  mainWindow.setTitle(`${APP_NAME} — ${mode}${age}${queue ? `, ${queue}` : ''}`);
}

async function reviewHeldEntries() {
  const held = (localMode.status() && localMode.status().conflicts) || [];
  if (!held.length) {
    return dialog.showMessageBox(mainWindow, { type: 'info', title: 'Held entries', message: 'No entries are held.' });
  }
  for (const entry of held) {
    // A new customer or supplier that looks like existing ones: it can also be
    // approved as one of them (Admin/Developer), so nothing new is created.
    const candidates = (!entry.unconfirmed && entry.overridable && entry.candidates) || [];
    const sameAs = candidates.map((c) => `Same as ${c.code} ${c.legalName}`.trim());
    const buttons = entry.unconfirmed
      ? ['Send it', 'Discard', 'Later']
      : entry.overridable
        ? [candidates.length ? 'Create as new (Admin/Developer)' : 'Approve (Admin/Developer)', ...sameAs, 'Discard', 'Later']
        : ['Discard', 'Later'];
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: entry.unconfirmed ? 'Unconfirmed entry' : 'Held entry',
      message: `${entry.kind} from ${new Date(entry.capturedAt).toLocaleString()}`,
      detail: entry.unconfirmed
        ? 'This PC stopped while the entry was being saved, so it is not certain it was saved. Send it if you made it; discard it if you did not.'
        : candidates.length
          ? `This new ${entry.kind.startsWith('supplier.') ? 'supplier' : entry.kind.startsWith('ledger_account.') ? 'account' : 'customer'} looks like an existing one. Create it as new, or choose the existing one it is: its entries from this PC then go to that one. Discarding drops it and the entries that name it.`
          : `The cloud did not apply it: ${entry.code}. Approving applies it anyway. Discarding drops it; the cloud is not changed.`,
      buttons,
      cancelId: buttons.length - 1,
    });
    const choice = buttons[response];
    const merged = sameAs.indexOf(choice);
    if (merged >= 0) localMode.decide(entry.operationId, 'approve', candidates[merged].id);
    else if (choice.startsWith('Approve') || choice.startsWith('Create as new') || choice === 'Send it')
      localMode.decide(entry.operationId, 'approve');
    else if (choice === 'Discard') localMode.decide(entry.operationId, 'discard');
  }
}

function openConnectWindow() {
  if (connectWindow) return connectWindow.focus();
  connectWindow = new BrowserWindow({
    width: 420,
    height: 460,
    parent: mainWindow || undefined,
    title: 'Connect this PC',
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'offline', 'connectPreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  connectWindow.setMenu(null);
  connectWindow.loadFile(path.join(__dirname, 'offline', 'connect.html'));
  connectWindow.on('closed', () => {
    connectWindow = null;
  });
}

ipcMain.handle('offline-pc:connect', (event, { username, password } = {}) => {
  if (!connectWindow || event.sender !== connectWindow.webContents) return { ok: false };
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) return { ok: false };
  if (!localMode.connect(username, password)) return { ok: false };
  return new Promise((resolve) => {
    pendingConnect = resolve;
    setTimeout(() => {
      if (pendingConnect === resolve) {
        pendingConnect = null;
        resolve({ ok: false });
      }
    }, 60_000);
  });
});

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
    // The cloud cannot be reached: open this PC's local copy when it is ready.
    if (localMode.ready() && !localMode.isLocalUrl(_validatedURL)) {
      mainWindow.loadURL(localMode.localUrl);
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
    if (parsed.origin === new URL(APP_URL).origin || localMode.isLocalUrl(url)) {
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
    openConnectWindow,
    reviewHeldEntries,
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
    if (!allowedHosts.includes(parsedUrl.hostname) && !localMode.isLocalUrl(navigationUrl)) {
      event.preventDefault();
      if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
        shell.openExternal(navigationUrl);
      }
    }
  });
});
