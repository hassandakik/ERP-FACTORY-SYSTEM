// What the offline copy says about itself: in the window's top bar, and in the
// box that opens from it.
const { heldCount, waitingCount } = require('./heldEntries');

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

/** "just now", "5 min ago", "3 h ago" or "2 days ago". */
function ago(time, now) {
  const minutes = Math.floor((now - new Date(time).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / (24 * 60))} days ago`;
}

const many = (count, one, more) => `${count} ${count === 1 ? one : more}`;

/** What keeps the copy from syncing, if anything. */
function attention(localMode) {
  const held = heldCount(localMode.status());
  if (held) return { tone: 'attention', text: `${many(held, 'entry needs', 'entries need')} your decision` };
  if (signInEnded(localMode)) return { tone: 'attention', text: 'Sign in again to keep syncing' };
  const [person] = localMode.status()?.signInNeeded || [];
  if (person) return { tone: 'attention', text: `${person.username} must sign in to send their entries` };
  const problem = localMode.problem();
  if (problem === 'PC_LOCAL_SCHEMA_MISMATCH') return { tone: 'busy', text: 'Waiting for the app update' };
  if (problem && PROBLEM_TEXT[problem] !== RETRIED) return { tone: 'attention', text: 'Offline copy needs attention' };
  return null;
}

/** The offline copy while the cloud answers. */
function syncText(localMode, now) {
  const progress = localMode.progress();
  if (progress) {
    const percent = Math.floor((100 * progress.done) / Math.max(progress.total, 1));
    return { tone: 'busy', text: `Downloading your data · ${percent}%` };
  }
  const status = localMode.status();
  if (!status?.copyComplete) return { tone: 'busy', text: 'Preparing the offline copy' };
  const waiting = waitingCount(status);
  if (waiting) return { tone: 'busy', text: `Sending ${many(waiting, 'entry', 'entries')}` };
  return { tone: 'good', text: status.lastSyncAt ? `Synced ${ago(status.lastSyncAt, now)}` : 'Synced' };
}

/** The status in the top bar: { tone: 'good' | 'busy' | 'offline' | 'attention', text, hint }. */
function barStatus({ localMode, online, onCopy, onOffice = false, now = Date.now() }) {
  const hint = localMode.enabled ? statusText(localMode) : '';
  const where = onOffice ? 'Working in the office main PC' : 'Working offline';
  if (onCopy || !online) {
    const waiting = localMode.enabled ? waitingCount(localMode.status()) : 0;
    const text = onCopy ? where : 'No internet';
    return { tone: 'offline', text: waiting ? `${text} · ${many(waiting, 'entry', 'entries')} to send` : text, hint };
  }
  if (!localMode.enabled) return { tone: 'good', text: 'Online', hint };
  return { ...(attention(localMode) || syncText(localMode, now)), hint };
}

module.exports = { barStatus, showOfflineStatus, statusText };
