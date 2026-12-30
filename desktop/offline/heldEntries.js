// The questions about entries the cloud held for review (menu: Held entries…).

const WAITING = ['capturing', 'pending', 'waiting'];

/** What still has to reach the cloud, in words; '' when nothing does. */
function waitingText(status) {
  const waiting = (status?.outbox || []).filter((o) => WAITING.includes(o.status));
  const held = (status?.conflicts || []).length;
  const signIn = (status?.signInNeeded || []).length;
  return [
    waiting.length ? `${waiting.reduce((n, o) => n + o.count, 0)} entries to send` : '',
    held ? `${held} held for review` : '',
    signIn ? `${signIn} must sign in again` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** The title-bar note: how old the copy is and what still has to reach the cloud. */
function titleNote({ status, onCopy, entries, progress = null }) {
  if (progress && !onCopy) return `downloading the offline copy, ${progress.done} of ${progress.total}`;
  const queue = waitingText(status);
  if (!onCopy && !status?.freshness?.warn && !queue) return null;
  const hours = status?.freshness?.hours;
  const age = hours == null ? 'never synced' : `last sync ${Math.floor(hours)}h ago`;
  const mode = onCopy ? (entries ? 'offline copy, ' : 'offline copy (read-only), ') : '';
  return `${mode}${age}${queue ? `, ${queue}` : ''}`;
}

const RECORD_NAMES = { supplier: 'supplier', ledger_account: 'account' };
const recordName = (entry) => RECORD_NAMES[entry.kind.split('.')[0]] || 'customer';

function heldDetail(entry, candidates) {
  if (entry.unconfirmed) {
    return 'This PC stopped while the entry was being saved, so it is not certain it was saved. Send it if you made it; discard it if you did not.';
  }
  if (candidates.length) {
    return `This new ${recordName(entry)} looks like an existing one. Create it as new, or choose the existing one it is: its entries from this PC then go to that one. Discarding drops it and the entries that name it.`;
  }
  if (entry.code === 'PHASE9_FACTORY_REVIEW_REQUIRED') {
    return 'Merges, bulk deletes and year-end work done offline wait for approval. Approving does it in the cloud on today’s data. Discarding drops it; the cloud is not changed.';
  }
  return `The cloud did not apply it: ${entry.code}. Approving applies it anyway. Discarding drops it; the cloud is not changed.`;
}

/** A new customer or supplier that looks like existing ones: it can also be approved as one of them (Admin/Developer). */
const candidatesOf = (entry) => (!entry.unconfirmed && entry.overridable && entry.candidates) || [];

function heldTitle(entry) {
  const who = entry.by ? ` by ${entry.by}` : '';
  return `${entry.what || entry.kind}${who} from ${new Date(entry.capturedAt).toLocaleString()}`;
}

function heldButtons(entry, candidates, sameAs) {
  if (entry.unconfirmed) return ['Send it', 'Discard', 'Later'];
  if (!entry.overridable) return ['Discard', 'Later'];
  const approve = candidates.length ? 'Create as new (Admin/Developer)' : 'Approve (Admin/Developer)';
  return [approve, ...sameAs, 'Discard', 'Later'];
}

const approves = (choice) => choice === 'Send it' || choice.startsWith('Approve') || choice.startsWith('Create as new');

async function decideOne({ dialog, getMainWindow, localMode }, entry) {
  const candidates = candidatesOf(entry);
  const sameAs = candidates.map((c) => `Same as ${c.code} ${c.legalName}`.trim());
  const buttons = heldButtons(entry, candidates, sameAs);
  const { response } = await dialog.showMessageBox(getMainWindow(), {
    type: 'question',
    title: entry.unconfirmed ? 'Unconfirmed entry' : 'Held entry',
    message: heldTitle(entry),
    detail: heldDetail(entry, candidates),
    buttons,
    cancelId: buttons.length - 1,
  });
  const choice = buttons[response];
  const merged = sameAs.indexOf(choice);
  if (merged >= 0) localMode.decide(entry.operationId, 'approve', candidates[merged].id);
  else if (approves(choice)) localMode.decide(entry.operationId, 'approve');
  else if (choice === 'Discard') localMode.decide(entry.operationId, 'discard');
}

async function reviewHeldEntries(context) {
  const { dialog, getMainWindow, localMode } = context;
  const held = localMode.status()?.conflicts || [];
  if (!held.length) {
    return dialog.showMessageBox(getMainWindow(), { type: 'info', title: 'Held entries', message: 'No entries are held.' });
  }
  for (const entry of held) await decideOne(context, entry);
}

/** The cloud refused a decision: why, in words. */
function decisionRefused(event) {
  return {
    type: 'warning',
    title: 'Held entry',
    message: 'The cloud refused that decision.',
    detail:
      event.code === 'OFFLINE_BROWSER_OVERRIDE_NOT_ALLOWED'
        ? 'Only an Admin or Developer can approve a held entry. Give this copy to one (Offline copy → Change the account of this copy…), then try again.'
        : String(event.code || 'Try again when the internet is up.'),
  };
}

module.exports = { decisionRefused, reviewHeldEntries, titleNote };
