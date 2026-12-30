// The "Use this PC offline" menu option: turns this PC's local copy on or off.
// The setting is read when the app starts, so a change restarts the app.

/** Entries on this PC the cloud does not have yet; null when that is not known. */
function unsentEntries(localMode) {
  const status = localMode.status();
  if (!status) return localMode.entries && localMode.everConnected() ? null : 0;
  const queued = (status.outbox || [])
    .filter((o) => ['capturing', 'pending', 'waiting'].includes(o.status))
    .reduce((total, o) => total + o.count, 0);
  return queued + (status.conflicts || []).length;
}

async function toggleOfflineUse({ app, dialog, localMode, getMainWindow }) {
  const turnOn = !localMode.enabled;
  if (!turnOn) {
    const unsent = unsentEntries(localMode);
    if (unsent !== 0) {
      await dialog.showMessageBox(getMainWindow(), {
        type: 'warning',
        title: 'Use this PC offline',
        message: 'This PC may still have entries the cloud does not have.',
        detail: 'Connect to the internet, choose Offline copy → Sync now, and decide any held entries. Then turn this off.',
      });
      return false;
    }
  }
  const { response } = await dialog.showMessageBox(getMainWindow(), {
    type: 'question',
    title: 'Use this PC offline',
    message: turnOn ? 'Keep a copy of your companies on this PC?' : 'Stop using this PC offline?',
    detail: turnOn
      ? 'The app restarts. Then choose Offline copy → Connect this PC… and sign in once while the internet is up. After that you can keep working without internet. The cloud stays the main copy.'
      : 'The app restarts and works online only. The copy already on this PC is kept.',
    buttons: [turnOn ? 'Turn on and restart' : 'Turn off and restart', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  });
  if (response !== 0) return false;
  localMode.setEnabled(turnOn);
  // The local database must be down before the restarted app opens it again.
  await localMode.stop();
  app.relaunch();
  app.exit(0);
  return true;
}

/** The cloud's answers when PC sync is switched off, or its database part is not installed. */
const NOT_OFFERED = ['OFFLINE_PC_SYNC_DISABLED', 'OFFLINE_PC_SYNC_NOT_INSTALLED'];

function statusText(localMode) {
  const status = localMode.status();
  if (NOT_OFFERED.includes(localMode.problem())) return 'Your cloud system does not offer offline copies yet.';
  if (localMode.problem() === 'PC_LOCAL_SCHEMA_MISMATCH') {
    return 'The cloud was updated. Syncing continues once this app is updated too, which happens by itself.';
  }
  if (localMode.problem()) return 'The offline copy has a problem.';
  if (!status) return 'The offline copy is being set up. The first start can take a few minutes.';
  if (status.needsLogin) return 'Not connected yet. Choose Offline copy → Connect this PC…';
  return status.copyComplete ? 'The offline copy is ready.' : 'The first copy is still downloading.';
}

/** People whose work waits because their cloud sign-in ran out. */
function signInNote(status) {
  const people = status?.signInNeeded || [];
  if (!people.length) return [];
  const names = people.map((person) => `${person.username} (${person.entries})`).join(', ');
  return [`Work waiting for its owner to sign in on this PC again with internet: ${names}`];
}

async function showOfflineStatus({ dialog, localMode, getMainWindow }) {
  const status = localMode.status();
  const problem = localMode.problem();
  await dialog.showMessageBox(getMainWindow(), {
    type: problem ? 'warning' : 'info',
    title: 'Offline copy',
    message: statusText(localMode),
    detail: [
      ...signInNote(status),
      `Last sync: ${status?.lastSyncAt ? new Date(status.lastSyncAt).toLocaleString() : 'never'}`,
      ...(problem ? [`Code: ${problem}`, `Log: ${localMode.logFile()}`] : []),
    ].join('\n'),
  });
}

module.exports = { showOfflineStatus, statusText, toggleOfflineUse, unsentEntries };
