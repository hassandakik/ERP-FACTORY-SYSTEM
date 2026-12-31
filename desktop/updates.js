// Automatic updates of the installed Windows app.
//
// Releases come from this repository's "desktop-updates" GitHub release (see
// the publish setting in electron-builder.config.js). electron-updater
// downloads only the parts that changed and checks the file's hash. The new
// version is installed when the person agrees to restart, or when they close
// the app. The Microsoft Store build is updated by the Store instead.
const fs = require('fs');
const path = require('path');

const CHECK_EVERY_MS = 60 * 60 * 1000;
/** While the offline copy waits for a new version. */
const CHECK_WAITING_MS = 5 * 60 * 1000;
const ASK_AGAIN_MS = 24 * 60 * 60 * 1000;

/** electron-updater, or null where this app does not update itself. */
function loadUpdater({ app }) {
  if (process.platform !== 'win32' || !app.isPackaged || process.windowsStore) return null;
  if (!fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return null;
  const { autoUpdater } = require('electron-updater');
  const log = (level) => (message) => {
    const line = `${new Date().toISOString()} ${level} ${String(message?.stack || message)}\n`;
    try {
      // At once: the lines about installing are written while the app closes.
      fs.appendFileSync(`${app.getPath('userData')}${path.sep}updates.log`, line);
    } catch {
      // A full disk must not stop the app.
    }
  };
  autoUpdater.logger = { info: log('info'), warn: log('warn'), error: log('error') };
  const { dakzoFingerprint, dakzoUnsigned } = require('./package.json');
  autoUpdater.disableWebInstaller = true;
  // Only a build made without a certificate skips the signature. An app that was
  // installed signed keeps its own pin and never takes an unsigned update.
  if (dakzoUnsigned === true) return autoUpdater;
  if (!/^[a-f0-9]{64}$/i.test(dakzoFingerprint || '')) {
    log('error')('The installed app has no signing fingerprint. Automatic updates are disabled.');
    return null;
  }
  require('./setup/signature').pinUpdates(autoUpdater, dakzoFingerprint);
  return autoUpdater;
}

/**
 * Whether the downloaded version may be installed now. One made for another
 * database schema than the cloud's would stop the offline copy from syncing,
 * so it waits until the cloud has that schema.
 */
function mayInstall(info, localMode) {
  if (!info) return false;
  if (!localMode.enabled) return true;
  const status = localMode.status();
  if (!status) return Boolean(localMode.problem());
  const wanted = info.vendor?.schemaVersion;
  return !status.cloudSchema || !wanted || status.cloudSchema === wanted;
}

/** Asks once a day whether to install the downloaded version now. */
function createQuestion({ updater, localMode, dialog, getMainWindow, now }) {
  let askedAt = -Infinity;
  let open = false;
  return async function ask(info, { again = false } = {}) {
    if (open || !getMainWindow() || !mayInstall(info, localMode)) return;
    if (!again && now() - askedAt < ASK_AGAIN_MS) return;
    open = true;
    askedAt = now();
    updater.logger?.info(`Asking to install ${info.version}`);
    const { response } = await (dialog.askUpdate
      ? dialog.askUpdate(getMainWindow(), info)
      : dialog.showMessageBox(getMainWindow(), {
      type: 'info',
      title: 'Update ready',
      message: `Version ${info.version} is ready to install.`,
      detail: 'Save your work first. The app closes, updates and opens again in about a minute.',
      buttons: ['Restart and update', 'When I close the app'],
      defaultId: 0,
      cancelId: 1,
    }));
    open = false;
    if (response !== 0 || !mayInstall(info, localMode)) return;
    // The local database must be closed before the installer replaces its files.
    await localMode.stop();
    updater.quitAndInstall(true, true);
  };
}

/** What "Check for updates" says about the answer. */
function checkResult(app, result) {
  if (!result) return ['Could not check for updates.', 'Check the internet connection and try again.'];
  return result.isUpdateAvailable
    ? [`Version ${result.updateInfo.version} is downloading.`, 'You can keep working. The app asks before it restarts.']
    : ['You have the latest version.', `Version ${app.getVersion()}`];
}

function createUpdates({ app, updater, localMode, dialog, getMainWindow, now = Date.now }) {
  const ask = createQuestion({ updater, localMode, dialog, getMainWindow, now });
  let downloaded = null;
  let checkedAt = -Infinity;

  /** Null without internet, or while a release is being replaced: the next check tries again. */
  function check() {
    checkedAt = now();
    return updater.checkForUpdates().catch(() => null);
  }

  function tick() {
    const waiting = localMode.problem() === 'PC_LOCAL_SCHEMA_MISMATCH';
    if (now() - checkedAt >= (waiting ? CHECK_WAITING_MS : CHECK_EVERY_MS)) check();
    ask(downloaded);
  }

  async function checkNow() {
    const say = ([message, detail]) =>
      dialog.showMessageBox(getMainWindow(), { type: 'info', title: 'Updates', message, detail });
    if (!updater) return say([`Version ${app.getVersion()}`, 'This version does not update itself.']);
    if (mayInstall(downloaded, localMode)) return ask(downloaded, { again: true });
    if (downloaded) {
      return say([`Version ${downloaded.version} is downloaded.`, 'It installs once your cloud system has the same update.']);
    }
    return say(checkResult(app, await check()));
  }

  function start() {
    if (!updater) return;
    updater.autoDownload = true;
    updater.on('error', () => {});
    updater.on('update-downloaded', (info) => {
      downloaded = info;
      // The updater has now prepared installing on quit; 'before-quit' decides
      // at that moment. A restart by the app itself (turning offline use on or
      // off) has no 'before-quit' and never installs.
      setImmediate(() => {
        updater.autoInstallOnAppQuit = false;
        ask(info);
      });
    });
    app.on('before-quit', () => {
      updater.autoInstallOnAppQuit = mayInstall(downloaded, localMode);
      if (downloaded) updater.logger?.info(`Closing; install ${downloaded.version}: ${updater.autoInstallOnAppQuit}`);
    });
    tick();
    setInterval(tick, 60_000);
  }

  return { checkNow, start };
}

module.exports = { createUpdates, loadUpdater };
