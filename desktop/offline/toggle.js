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
        detail:
          'Connect to the internet, choose Offline copy → Sync now, and decide any held entries. Then turn this off.',
      });
      return false;
    }
  }
  const { response } = await dialog.showMessageBox(getMainWindow(), {
    type: 'question',
    title: 'Use this PC offline',
    message: turnOn ? 'Keep a copy of your companies on this PC?' : 'Stop using this PC offline?',
    detail: turnOn
      ? 'The app restarts and, once you are signed in, downloads the copy in the background. After that you can keep working without internet. The cloud stays the main copy.'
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

const NOT_OFFERED = 'Your cloud system does not offer offline copies yet.';
const RETRIED = 'The last sync did not finish. The app tries again by itself every minute.';

/** What each failure means for the person; any other one is "a problem", with its code. */
const PROBLEM_TEXT = {
  OFFLINE_PC_SYNC_DISABLED: NOT_OFFERED,
  OFFLINE_PC_SYNC_NOT_INSTALLED: NOT_OFFERED,
  PC_LOCAL_SCHEMA_MISMATCH:
    'The cloud was updated. Syncing continues once this app is updated too, which happens by itself.',
  PC_DISK_SPACE_LOW: 'This PC has too little free space for an offline copy (it needs 10 GB). It works online only.',
  PC_SYNC_TWO_FACTOR_REQUIRED:
    'An account with two-step sign-in cannot keep an offline copy. Sign in on this PC with the staff account that works here.',
  // The internet or the cloud was away for a moment.
  PC_AGENT_SYNC_FAILED: RETRIED,
  PC_SYNC_CLOUD_REFUSED: RETRIED,
  OFFLINE_PC_SYNC_RETRY: RETRIED,
  API_RATE_LIMITED: RETRIED,
};
const SIGN_IN_AGAIN =
  'Sign in to the ERP in this app; if you are signed in already, sign out first. The offline copy then continues by itself.';

/** The cloud ended this PC's sign-in: not a fault, and signing in again solves it. */
const signInEnded = (localMode) =>
  Boolean(localMode.status()?.needsLogin) && [undefined, RETRIED].includes(PROBLEM_TEXT[localMode.problem()]);

function copyText(status, progress) {
  if (progress) {
    return `The first copy is downloading in the background: ${progress.done} of ${progress.total} lists. You can keep working.`;
  }
  if (!status) return 'The offline copy is being set up. The first start can take a few minutes.';
  return status.copyComplete ? 'The offline copy is ready.' : 'The first copy is still downloading.';
}

function statusText(localMode) {
  if (signInEnded(localMode)) return SIGN_IN_AGAIN;
  const problem = localMode.problem();
  if (problem) return PROBLEM_TEXT[problem] || 'The offline copy has a problem.';
  return copyText(localMode.status(), localMode.progress?.());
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
  const problem = signInEnded(localMode) ? null : localMode.problem();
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
