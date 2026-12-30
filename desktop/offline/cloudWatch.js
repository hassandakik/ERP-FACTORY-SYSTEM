// Moves the window between the cloud and the offline copy by itself.
//
// The website keeps a saved copy of its own page, so without internet that page
// still opens and the window never reports a failed load. The app therefore asks
// the cloud itself. Without it the window moves to the office main PC's copy or
// this PC's own; when the cloud answers again and the work saved here has been
// sent, it moves back. A page somebody used since it opened may hold unsaved
// work: it is left alone until they open another page.

const { createPageUse, pathOf, sameScreen } = require('./pageUse');

const CHECK_EVERY_MS = 15_000;
/** A page that just opened is given a moment to finish what the last one was saving. */
const SETTLE_MS = 1_500;
/** Entries the cloud keeps refusing must not hold the window on the copy for good. */
const WAIT_FOR_SENDING = 8;

/** Any answer counts: a cloud that is being updated is not an internet outage. */
async function answersAtAll(ask) {
  try {
    await ask();
    return true;
  } catch {
    return false;
  }
}

/** Where the window is, and moving it to the other side on the same screen. */
function createSides({ cloudUrl, copy, page }) {
  const url = () => page()?.getURL() || '';
  const onCloud = () => url().startsWith(`${cloudUrl}/`);
  const onOfflinePage = () => url().endsWith('/offline.html');
  return {
    url,
    onCloud,
    onOfflinePage,
    onCopy: () => copy.isCopyUrl(url()),
    /** From the cloud's page, or the app's own "No connection" page, to a copy that is ready. */
    async openCopy() {
      await copy.refresh();
      if (copy.ready() && (onCloud() || onOfflinePage())) page().loadURL(`${copy.url()}${sameScreen(url())}`);
    },
    openCloud: () => page().loadURL(`${cloudUrl}${sameScreen(url())}`),
  };
}

/** How often in a row the cloud answered or did not, and whether it counts as reachable. */
function createAnswers(onChange) {
  let online = true;
  let count = 0;
  const setOnline = (now) => {
    if (online === now) return;
    online = now;
    onChange();
  };
  return {
    online: () => online,
    /** Answers since the last miss. */
    inARow: () => Math.max(count, 0),
    found() {
      count = Math.max(count, 0) + 1;
      setOnline(true);
    },
    /** One missed answer may be a hiccup; `sure` when the window could not load its page. */
    missed({ sure = false } = {}) {
      count = Math.min(count, 0) - 1;
      if (sure || count <= -2) setOnline(false);
    },
  };
}

function createCloudWatch({ cloudUrl, copy, page, unsent, syncNow, askToMove, probe, onChange = () => {} }) {
  const use = createPageUse();
  const sides = createSides({ cloudUrl, copy, page });
  const answers = createAnswers(onChange);
  let asked = false;
  let staying = false;

  const reachable = () => answersAtAll(() => probe(`${cloudUrl}/sw.js`));
  const sent = () => unsent() === 0 || answers.inARow() >= WAIT_FOR_SENDING;

  /** Moves the window to the side it belongs on now, unless its page is in use. */
  async function settle() {
    if (use.used()) return;
    if (!answers.online()) return sides.openCopy();
    if (answers.inARow() >= 2 && sides.onCopy() && !staying && sent()) sides.openCloud();
  }

  /** A page was just opened, so nothing can have been typed in it yet. */
  async function opened() {
    use.opened(sides.url());
    if (!copy.enabled() || !sides.onCloud() || (await reachable())) return;
    answers.missed({ sure: true });
    await sides.openCopy();
  }

  function movedInPage(to) {
    if (!use.moved(to)) return;
    // Signed in to the office main PC once: that is all the visit was for.
    if (!pathOf(to).startsWith('/login')) staying = false;
    setTimeout(settle, SETTLE_MS);
  }

  async function lost() {
    answers.missed();
    if (answers.online()) return;
    if (!use.used()) return sides.openCopy();
    if (asked || !sides.onCloud()) return;
    await copy.refresh();
    if (!copy.ready()) return;
    asked = true;
    if (await askToMove()) await sides.openCopy();
  }

  async function found() {
    asked = false;
    answers.found();
    // What was saved here goes to the cloud at once, not at the next minute.
    if (answers.inARow() === 1) syncNow();
    if (sides.onOfflinePage()) return page().loadURL(cloudUrl);
    await settle();
  }

  async function check() {
    if (page()) await ((await reachable()) ? found() : lost());
  }

  return {
    online: answers.online,
    /** The window itself could not load the page it was sent to. */
    unreachable: () => answers.missed({ sure: true }),
    opened,
    check,
    /** A copy became ready, maybe after the page was opened without internet. */
    async copyReady() {
      if (!answers.online()) await settle();
    },
    /** Opens the office main PC on request: the window stays there until somebody signed in. */
    visit(target) {
      staying = true;
      page()?.loadURL(target);
    },
    watch(contents) {
      contents.on('did-navigate', opened);
      contents.on('did-navigate-in-page', (_event, to, isMainFrame) => isMainFrame && movedInPage(to));
      contents.on('input-event', (_event, input) => use.use(input));
    },
    start: () => setInterval(check, CHECK_EVERY_MS),
  };
}

module.exports = { createCloudWatch, sameScreen };
