// The "Offline copy" menu. It is shown only when this build contains the local
// server; the items that need the copy appear once this PC is used offline.
const { mainPcItems, otherPcItems } = require('./officeMenu');
const { showOfflineStatus, toggleOfflineUse } = require('./toggle');

function copyItems(context) {
  const { dialog, getMainWindow, localMode, openConnectWindow, reviewHeldEntries } = context;
  const open = (url) => getMainWindow() && getMainWindow().loadURL(url);
  return [
    { type: 'separator' },
    { label: 'Status…', click: () => showOfflineStatus({ dialog, localMode, getMainWindow }) },
    { label: 'Sync now', click: () => localMode.syncNow() },
    { label: 'Held entries…', click: reviewHeldEntries },
    // Only to give the copy to another account; it signs in by itself otherwise.
    { label: 'Change the account of this copy…', click: openConnectWindow },
    {
      label: localMode.entries ? 'Open offline copy' : 'Open offline copy (read-only)',
      click: () => localMode.ready() && open(localMode.localUrl),
    },
    { type: 'separator' },
    ...(context.office ? mainPcItems(context) : []),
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
  const submenu = [useOffline, ...(localMode.enabled ? copyItems(context) : [])];
  if (context.office) {
    // The main PC itself does not work in another one's copy.
    if (!context.office.sharing()) submenu.push({ type: 'separator' }, ...otherPcItems(context));
    if (context.office.copy.enabled()) {
      submenu.push({ label: 'Back to the cloud', click: () => getMainWindow()?.loadURL(context.APP_URL) });
    }
  }
  return [{ label: 'Offline copy', submenu }];
}

module.exports = { offlineCopyMenu };
