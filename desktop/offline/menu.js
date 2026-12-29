// The "Offline copy" menu. It is shown only when this build contains the local
// server; the items that need the copy appear once this PC is used offline.
const { showOfflineStatus, toggleOfflineUse } = require('./toggle');

function copyItems({ dialog, getMainWindow, localMode, openConnectWindow, reviewHeldEntries, APP_URL }) {
  const open = (url) => getMainWindow() && getMainWindow().loadURL(url);
  return [
    { type: 'separator' },
    { label: 'Connect this PC…', click: openConnectWindow },
    { label: 'Sync now', click: () => localMode.syncNow() },
    { label: 'Status…', click: () => showOfflineStatus({ dialog, localMode, getMainWindow }) },
    { label: 'Held entries…', click: reviewHeldEntries },
    {
      label: localMode.entries ? 'Open offline copy' : 'Open offline copy (read-only)',
      click: () => localMode.ready() && open(localMode.localUrl),
    },
    { label: 'Back to the cloud', click: () => open(APP_URL) },
  ];
}

/** The menu as a list, empty in an online-only build. */
function offlineCopyMenu(context) {
  const { app, dialog, getMainWindow, localMode } = context;
  if (!localMode.available && !localMode.enabled) return [];
  const useOffline = {
    label: 'Use this PC offline',
    type: 'checkbox',
    checked: localMode.enabled,
    click: async (item) => {
      // The box follows the saved setting, not the click.
      item.checked = localMode.enabled;
      await toggleOfflineUse({ app, dialog, localMode, getMainWindow });
    },
  };
  return [{ label: 'Offline copy', submenu: [useOffline, ...(localMode.enabled ? copyItems(context) : [])] }];
}

module.exports = { offlineCopyMenu };
