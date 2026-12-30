// Moves the window between the cloud and the offline copy by itself.
//
// The website keeps a saved copy of its own page, so without internet that page
// still opens and the window never reports a failed load. The app therefore asks
// the cloud itself. Without it the window moves to the office main PC's copy or
// this PC's own; when the cloud answers again and the work saved here has been
// sent, it moves back. A page somebody used since it opened may hold unsaved
// work: it is left alone until they open another page.

const CHECK_EVERY_MS = 15_000;
/** A page that just opened is given a moment to finish what the last one was saving. */
const SETTLE_MS = 1_500;
/** Entries the cloud keeps refusing must not hold the window on the copy for good. */
const WAIT_FOR_SENDING = 8;
const USES = ['mouseDown', 'keyDown', 'rawKeyDown', 'touchStart'];

/** Any answer counts: a cloud that is being updated is not an internet outage. */
async function answersAtAll(ask) {
  try {
    await ask();
    return true;
  } catch {
    return false;
  }
}

const pathOf = (url) => (URL.canParse(url) ? new URL(url).pathname : '');

/** The same screen on the other side; one that names a record or a filter starts at the front page. */
function sameScreen(url) {
  if (!URL.canParse(url)) return '/';
  const { pathname, search } = new URL(url);
  return search || /\d/.test(pathname) || pathname.startsWith('/login') ? '/' : pathname;
}

/** Whether the page was used since it opened, and which screen it is on. */
function createPageUse() {
  let path = '';
  let used = false;
  return {
    used: () => used,
    use(input) {
      if (USES.includes(input?.type)) used = true;
    },
    opened(url) {
      path = pathOf(url);
      used = false;
    },
    /** The ERP changed its address without a new load; true when that opened another screen. */
    moved(url) {
      if (pathOf(url) === path) return false;
      path = pathOf(url);
      used = false;
      return true;
    },
  };
}

function createCloudWatch({ cloudUrl, copy, page, unsent, syncNow, askToMove, probe, onChange = () => {} }) {
  const use = createPageUse();
  let online = true;
  let failures = 0;
  let answers = 0;
  let asked = false;
  let staying = false;

  const reachable = () => answersAtAll(() => probe(`${cloudUrl}/sw.js`));
  const url = () => page()?.getURL() || '';
  const onCloud = () => url().startsWith(`${cloudUrl}/`);
  const onOfflinePage = () => url().endsWith('/offline.html');

  function setOnline(now) {
    if (online === now) return;
    online = now;
    onChange();
  }

  /** From the cloud's page, or the app's own "No connection" page, to a copy that is ready. */
  async function openCopy() {
    await copy.refresh();
    if (copy.ready() && (onCloud() || onOfflinePage())) page().loadURL(`${copy.url()}${sameScreen(url())}`);
  }

  const mayReturn = () => copy.isCopyUrl(url()) && !staying && (unsent() === 0 || answers >= WAIT_FOR_SENDING);

  /** Moves the window to the side it belongs on now, unless its page is in use. */
  async function settle() {
    if (use.used()) return;
    if (!online) return openCopy();
    if (answers >= 2 && mayReturn()) page().loadURL(`${cloudUrl}${sameScreen(url())}`);
  }

  /** A page was just opened, so nothing can have been typed in it yet. */
  async function opened() {
    use.opened(url());
    if (!copy.enabled() || !onCloud()) return;
    if (await reachable()) return;
    setOnline(false);
    await openCopy();
  }

  function movedInPage(to) {
    if (!use.moved(to)) return;
    // Signed in to the office main PC once: that is all the visit was for.
    if (!pathOf(to).startsWith('/login')) staying = false;
    setTimeout(settle, SETTLE_MS);
  }

  async function lost() {
    answers = 0;
    failures += 1;
    if (failures < 2) return;
    setOnline(false);
    if (!use.used()) return openCopy();
    if (asked || !onCloud()) return;
    await copy.refresh();
    if (!copy.ready()) return;
    asked = true;
    if (await askToMove()) await openCopy();
  }

  async function found() {
    failures = 0;
    asked = false;
    answers += 1;
    // What was saved here goes to the cloud at once, not at the next minute.
    if (answers === 1) syncNow();
    setOnline(true);
    if (onOfflinePage()) return page().loadURL(cloudUrl);
    await settle();
  }

  async function check() {
    if (page()) await ((await reachable()) ? found() : lost());
  }

  return {
    online: () => online,
    /** The window itself could not load the page it was sent to. */
    unreachable() {
      answers = 0;
      setOnline(false);
    },
    opened,
    movedInPage,
    check,
    /** A copy became ready, maybe after the page was opened without internet. */
    async copyReady() {
      if (!online && !use.used()) await openCopy();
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
