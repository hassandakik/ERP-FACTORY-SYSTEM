// The app's window: its own slim top bar (bar.html) with the ERP page below it.
//
// The bar is the window's own page and the ERP is a separate view, so the ERP
// never shares a page, a preload or a permission with the bar. Windows draws
// its minimise, maximise and close buttons on the bar in the bar's colours.
const path = require('path');

const BAR_HEIGHT = 44;
const COLORS = { bar: '#0c0b09', symbols: '#cbbf9f', page: '#0c0b09' };

const isolated = (preload) => ({
  preload,
  contextIsolation: true,
  nodeIntegration: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
});

/** Keeps the page right under the bar; full screen shows the page alone. */
function keepLayout(window, view) {
  const layout = () => {
    const { width, height } = window.getContentBounds();
    const top = window.isFullScreen() ? 0 : BAR_HEIGHT;
    view.setBounds({ x: 0, y: top, width, height: Math.max(height - top, 0) });
  };
  for (const event of ['resize', 'enter-full-screen', 'leave-full-screen']) window.on(event, layout);
  layout();
}

/** `onAction` gets 'menu', 'reload' or 'status' when that part of the bar is clicked. */
function createFrame({ BrowserWindow, WebContentsView, ipcMain, title, icon, pagePreload, onAction }) {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title,
    icon,
    show: false,
    backgroundColor: COLORS.page,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: COLORS.bar, symbolColor: COLORS.symbols, height: BAR_HEIGHT - 1 },
    webPreferences: { ...isolated(path.join(__dirname, 'barPreload.js')), sandbox: true },
  });
  const view = new WebContentsView({ webPreferences: isolated(pagePreload) });
  view.setBackgroundColor(COLORS.page);
  window.contentView.addChildView(view);
  keepLayout(window, view);
  const page = view.webContents;

  let shown = { loading: true };
  const show = (changes) => {
    shown = { ...shown, ...changes };
    if (!window.isDestroyed()) window.webContents.send('frame:show', shown);
  };
  page.on('did-start-loading', () => show({ loading: true }));
  page.on('did-stop-loading', () => show({ loading: false }));

  const fromBar = (event) => !window.isDestroyed() && event.sender === window.webContents;
  const act = (event, action) => {
    if (!fromBar(event) || !['menu', 'reload', 'status'].includes(action)) return;
    onAction(action);
    page.focus();
  };
  const barReady = (event) => fromBar(event) && show({});
  ipcMain.on('frame:action', act);
  ipcMain.on('frame:ready', barReady);
  window.on('focus', () => page.focus());
  window.on('closed', () => {
    ipcMain.removeListener('frame:action', act);
    ipcMain.removeListener('frame:ready', barReady);
    // A view does not end with its window by itself.
    page.close();
  });
  window.webContents.loadFile(path.join(__dirname, 'bar.html'));

  return { window, page, show };
}

module.exports = { BAR_HEIGHT, createFrame };
