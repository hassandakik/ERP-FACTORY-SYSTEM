// Extracted from ./main.js
// The application menu. main.js passes in the Electron modules it loaded and a
// getter for its current window, so this module keeps no state of its own and
// every click reads the window that is open at that moment.
const { showOfflineStatus, toggleOfflineUse } = require('./offline/toggle');

function buildApplicationMenu({
  app,
  Menu,
  dialog,
  shell,
  getMainWindow,
  localMode,
  openConnectWindow,
  reviewHeldEntries,
  APP_URL,
  ICON_PATH,
}) {
  const offlineCopyItems = () => [
    { type: 'separator' },
    { label: 'Connect this PC…', click: openConnectWindow },
    { label: 'Sync now', click: () => localMode.syncNow() },
    { label: 'Status…', click: () => showOfflineStatus({ dialog, localMode, getMainWindow }) },
    { label: 'Held entries…', click: reviewHeldEntries },
    {
      label: localMode.entries ? 'Open offline copy' : 'Open offline copy (read-only)',
      click: () => getMainWindow() && localMode.ready() && getMainWindow().loadURL(localMode.localUrl),
    },
    { label: 'Back to the cloud', click: () => getMainWindow() && getMainWindow().loadURL(APP_URL) },
  ];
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
    ...(localMode.available || localMode.enabled
      ? [
          {
            label: 'Offline copy',
            submenu: [
              {
                label: 'Use this PC offline',
                type: 'checkbox',
                checked: localMode.enabled,
                click: async (item) => {
                  // The box follows the saved setting, not the click.
                  item.checked = localMode.enabled;
                  await toggleOfflineUse({ app, dialog, localMode, getMainWindow });
                },
              },
              ...(localMode.enabled ? offlineCopyItems() : []),
            ],
          },
        ]
      : []),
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
