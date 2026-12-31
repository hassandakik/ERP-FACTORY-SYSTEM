// The menu items about the offline copy. The copy downloads, syncs and opens by
// itself (cloudWatch.js), so nothing here is needed for daily work. An
// online-only build has none of them.
const { heldCount } = require('./heldEntries');
const { mainPcItems, otherPcItems } = require('./officeMenu');
const { showOfflineStatus } = require('./statusText');

function copyItems({ dialog, getMainWindow, localMode, reviewHeldEntries }) {
  const held = heldCount(localMode.status());
  return [
    { label: 'Offline copy…', click: () => showOfflineStatus({ dialog, localMode, getMainWindow }) },
    ...(held ? [{ label: `Held entries (${held})…`, click: reviewHeldEntries }] : []),
  ];
}

function officeItems(context) {
  const { localMode, office, openConnectWindow } = context;
  return [
    ...(localMode.enabled ? mainPcItems(context) : []),
    // The main PC itself does not work in another one's copy.
    ...(office.sharing() ? [] : otherPcItems(context)),
    // Only to give the copy to another account; it signs in by itself otherwise.
    ...(localMode.enabled
      ? [{ type: 'separator' }, { label: 'Change the account of this copy…', click: openConnectWindow }]
      : []),
  ];
}

function offlineItems(context) {
  const { localMode } = context;
  if (!localMode.available && !localMode.enabled) return [];
  return [
    ...(localMode.enabled ? copyItems(context) : []),
    { label: 'Office and offline', submenu: officeItems(context) },
    { type: 'separator' },
  ];
}

module.exports = { offlineItems };
