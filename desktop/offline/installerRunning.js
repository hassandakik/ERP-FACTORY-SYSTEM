// Opened again right after closing, the app can start while the new version is
// still being copied: its own program is in place, the database's is not yet.
const { execFile } = require('child_process');

/** Matches artifactName in electron-builder.config.js. */
const INSTALLER = 'HMD-ERP-Setup';
const LONGEST_WAIT_MS = 5 * 60 * 1000;

/** Whether an installer of this app runs on this PC. */
function installerRunning() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', `IMAGENAME eq ${INSTALLER}*`, '/FO', 'CSV', '/NH'], { windowsHide: true }, (error, out) =>
      resolve(!error && out.includes(INSTALLER)),
    );
  });
}

/** Resolves when no installer runs; after five minutes the app goes on without waiting. */
async function waitForInstaller({
  running = installerRunning,
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
} = {}) {
  const started = now();
  while (now() - started < LONGEST_WAIT_MS && (await running())) await pause(2_000);
}

module.exports = { INSTALLER, waitForInstaller };
