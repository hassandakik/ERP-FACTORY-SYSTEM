// Extracted from ./main.js
// The application menu. main.js passes in the Electron modules it loaded and a
// getter for its current window, so this module keeps no state of its own and
// every click reads the window that is open at that moment.
const { offlineCopyMenu } = require('./offline/menu');

/** `context` also carries what the Offline copy menu needs (offline/menu.js). */
function buildApplicationMenu(context) {
  const { app, Menu, dialog, shell, getMainWindow, updates, APP_URL, ICON_PATH } = context;
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => getMainWindow() && getMainWindow().webContents.reload(),
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => getMainWindow() && getMainWindow().webContents.reloadIgnoringCache(),
        },
        { label: 'Check for updates…', click: () => updates.checkNow() },
        { type: 'separator' },
        {
          label: 'Exit',
          accelerator: 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Zoom In',
          accelerator: 'CmdOrCtrl+=',
          click: () => {
            if (getMainWindow()) {
              const factor = getMainWindow().webContents.getZoomFactor();
              getMainWindow().webContents.setZoomFactor(Math.min(factor + 0.1, 3.0));
            }
          },
        },
        {
          label: 'Zoom Out',
          accelerator: 'CmdOrCtrl+-',
          click: () => {
            if (getMainWindow()) {
              const factor = getMainWindow().webContents.getZoomFactor();
              getMainWindow().webContents.setZoomFactor(Math.max(factor - 0.1, 0.5));
            }
          },
        },
        {
          label: 'Reset Zoom',
          accelerator: 'CmdOrCtrl+0',
          click: () => getMainWindow() && getMainWindow().webContents.setZoomFactor(1.0),
        },
        { type: 'separator' },
        {
          label: 'Toggle Fullscreen',
          accelerator: 'F11',
          click: () => getMainWindow() && getMainWindow().setFullScreen(!getMainWindow().isFullScreen()),
        },
      ],
    },
    ...offlineCopyMenu(context),
    {
      label: 'Help',
      submenu: [
        {
          label: 'About ERP Warehouse',
          click: () => {
            dialog.showMessageBox(getMainWindow(), {
              type: 'info',
              title: 'About ERP Warehouse',
              message: 'ERP Warehouse',
              detail: `Version: ${app.getVersion()}\nDakzo Systems\nhttps://www.hmdinternationalgroup.com`,
              icon: ICON_PATH,
            });
          },
        },
        {
          label: 'Open in Browser',
          click: () => shell.openExternal(APP_URL),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

module.exports = { buildApplicationMenu };
