// Notices that the cloud cannot be reached while the window shows it.
//
// The website keeps a saved copy of its own page, so without internet that page
// still opens and the window never reports a failed load. The app therefore asks
// the cloud itself: a page opened without internet moves to the office main
// PC's copy or this PC's own; a page already in use is only replaced when the
// person agrees, because it may hold unsaved work.

const CHECK_EVERY_MS = 15_000;

/** Any answer counts: a cloud that is being updated is not an internet outage. */
async function answersAtAll(ask) {
  try {
    await ask();
    return true;
  } catch {
    return false;
  }
}

function createCloudWatch({ cloudUrl, copy, getMainWindow, dialog, probe }) {
  let failures = 0;
  let asked = false;
  let openedOffline = false;

  const reachable = () => answersAtAll(() => probe(`${cloudUrl}/sw.js`));

  function showsCloud() {
    const window = getMainWindow();
    return Boolean(window) && window.webContents.getURL().startsWith(`${cloudUrl}/`);
  }

  async function openCopy() {
    await copy.refresh();
    if (showsCloud() && copy.ready()) getMainWindow().loadURL(copy.url());
  }

  /** A cloud page was just opened, so nothing can have been typed in it yet. */
  async function opened() {
    if (!copy.enabled() || !showsCloud()) return;
    openedOffline = !(await reachable());
    if (openedOffline) await openCopy();
  }

  /** A copy became ready, maybe after the page was opened without internet. */
  async function copyReady() {
    if (openedOffline && !(await reachable())) await openCopy();
  }

  async function ask() {
    asked = true;
    const { response } = await dialog.showMessageBox(getMainWindow(), {
      type: 'question',
      title: 'No internet',
      message: 'The cloud system cannot be reached.',
      detail:
        'You can continue in the offline copy. Anything not yet saved on this page will be lost. When the internet is back, choose Offline copy → Back to the cloud.',
      buttons: ['Open offline copy', 'Stay on this page'],
      defaultId: 1,
      cancelId: 1,
    });
    if (response === 0) await openCopy();
  }

  async function check() {
    if (!copy.enabled() || !showsCloud()) return;
    if (await reachable()) {
      failures = 0;
      asked = false;
      openedOffline = false;
      return;
    }
    failures += 1;
    if (failures < 2 || asked) return;
    await copy.refresh();
    if (copy.ready()) await ask();
  }

  return {
    opened,
    copyReady,
    check,
    start(app) {
      app.on('browser-window-created', (_event, window) => window.webContents.on('did-navigate', opened));
      setInterval(check, CHECK_EVERY_MS);
    },
  };
}

module.exports = { createCloudWatch };
