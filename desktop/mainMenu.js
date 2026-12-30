// The app's one menu: it opens from the top bar, and is also installed as the
// application menu so its keyboard shortcuts work. main.js passes in the
// Electron modules it loaded and getters for its current window and page, so
// this module keeps no state and every click reads what is open at that moment.
const { offlineItems } = require('./offline/menu');

function zoomBy(getPage, step) {
  const page = getPage();
  if (page) page.setZoomFactor(Math.min(Math.max(page.getZoomFactor() + step, 0.5), 3));
}

function viewItems({ getMainWindow, getPage }) {
  return [
    { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => getPage()?.reload() },
    { label: 'Force reload', accelerator: 'CmdOrCtrl+Shift+R', click: () => getPage()?.reloadIgnoringCache() },
    { type: 'separator' },
    { label: 'Zoom in', accelerator: 'CmdOrCtrl+=', click: () => zoomBy(getPage, 0.1) },
    { label: 'Zoom out', accelerator: 'CmdOrCtrl+-', click: () => zoomBy(getPage, -0.1) },
    { label: 'Reset zoom', accelerator: 'CmdOrCtrl+0', click: () => getPage()?.setZoomFactor(1) },
    {
      label: 'Full screen',
      accelerator: 'F11',
      click: () => getMainWindow()?.setFullScreen(!getMainWindow().isFullScreen()),
    },
  ];
}

function appItems({ app, dialog, shell, getMainWindow, updates, APP_URL, ICON_PATH }) {
  return [
    { label: 'Check for updates…', click: () => updates.checkNow() },
    { label: 'Open in browser', click: () => shell.openExternal(APP_URL) },
    {
      label: 'About ERP Warehouse',
      click: () =>
        dialog.showMessageBox(getMainWindow(), {
          type: 'info',
          title: 'About ERP Warehouse',
          message: 'ERP Warehouse',
          detail: `Version: ${app.getVersion()}\nDakzo Systems\nhttps://www.hmdinternationalgroup.com`,
          icon: ICON_PATH,
        }),
    },
    { type: 'separator' },
    { label: 'Exit', accelerator: 'Alt+F4', click: () => app.quit() },
  ];
}

/** `context` also carries what the offline items need (offline/menu.js). */
const menuItems = (context) => [
  ...viewItems(context),
  { type: 'separator' },
  ...offlineItems(context),
  ...appItems(context),
];

function buildApplicationMenu(context) {
  const { Menu } = context;
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'ERP Warehouse', submenu: menuItems(context) }]));
}

/** Opens the menu from the top bar, with what is true at this moment. */
function openMenu(context) {
  context.Menu.buildFromTemplate(menuItems(context)).popup({ window: context.getMainWindow() });
}

module.exports = { buildApplicationMenu, openMenu };
