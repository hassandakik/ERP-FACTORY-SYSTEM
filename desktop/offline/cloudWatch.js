// Notices that the cloud cannot be reached while the window shows it.
//
// The website keeps a saved copy of its own page, so without internet that page
// still opens and the window never reports a failed load. The app therefore asks
// the cloud itself: a page opened without internet moves to this PC's copy; a
// page already in use is only replaced when the person agrees, because it may
// hold unsaved work.

const CHECK_EVERY_MS = 15_000;

function createCloudWatch({ cloudUrl, localMode, getMainWindow, dialog, probe }) {
  let failures = 0;
  let asked = false;
  let openedOffline = false;

  /** Any answer counts: a cloud that is being updated is not an internet outage. */
  async function reachable() {
    try {
      await probe(`${cloudUrl}/sw.js`);
      return true;
    } catch {
      return false;
    }
  }

  function showsCloud() {
    const window = getMainWindow();
    return Boolean(window) && window.webContents.getURL().startsWith(`${cloudUrl}/`);
  }

  function openCopy() {
    if (showsCloud() && localMode.ready()) getMainWindow().loadURL(localMode.localUrl);
  }

  /** A cloud page was just opened, so nothing can have been typed in it yet. */
  async function opened() {
    if (!localMode.enabled || !showsCloud()) return;
    openedOffline = !(await reachable());
    if (openedOffline) openCopy();
  }

  /** The PC's copy became ready, maybe after the page was opened without internet. */
  async function copyReady() {
    if (openedOffline && !(await reachable())) openCopy();
  }

  async function ask() {
    asked = true;
    const { response } = await dialog.showMessageBox(getMainWindow(), {
      type: 'question',
      title: 'No internet',
      message: 'The cloud system cannot be reached.',
      detail:
        'You can continue in the offline copy on this PC. Anything not yet saved on this page will be lost. When the internet is back, choose Offline copy → Back to the cloud.',
      buttons: ['Open offline copy', 'Stay on this page'],
      defaultId: 1,
      cancelId: 1,
    });
    if (response === 0) openCopy();
  }

  async function check() {
    if (!localMode.ready() || !showsCloud()) return;
    if (await reachable()) {
      failures = 0;
      asked = false;
      openedOffline = false;
      return;
    }
    failures += 1;
    if (failures >= 2 && !asked) await ask();
  }

  return {
    opened,
    copyReady,
    check,
    start(app) {
      if (!localMode.enabled) return;
      app.on('browser-window-created', (_event, window) => window.webContents.on('did-navigate', opened));
      setInterval(check, CHECK_EVERY_MS);
    },
  };
}

module.exports = { createCloudWatch };
