// The offline copy's two programs, started from the app: the sync process and
// the ERP server on the PC's own database.
const { app } = require('electron');
const { fork } = require('child_process');
const fs = require('fs');
const path = require('path');
const { secret, userFile } = require('./userFiles');

/** Where the bundled ERP server lives (staged by desktop/scripts/stage-local-server.mjs). */
function serverRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'erp-server')
    : path.join(__dirname, '..', 'build', 'erp-server');
}

/** The sync process; what it writes to stderr goes to offline-pc.log. */
function forkAgent(databaseUrl, cloud) {
  const root = serverRoot();
  const log = fs.openSync(userFile('offline-pc.log'), 'w');
  const agent = fork(path.join(root, 'scripts', 'pc-sync', 'local', 'run-agent.mjs'), [], {
    cwd: root,
    execPath: process.execPath,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PC_LOCAL_DATABASE_URL: databaseUrl,
      ...cloud,
      PC_SYNC_COOKIE: secret('cloud-cookie', () => '') || '',
    },
    stdio: ['pipe', 'pipe', log, 'ipc'],
  });
  fs.closeSync(log);
  return agent;
}

/** The ERP server on the PC's own database; its errors go to offline-pc.log too. */
function forkServer(databaseUrl, config, cloud) {
  const root = serverRoot();
  const log = fs.openSync(userFile('offline-pc.log'), 'a');
  const server = fork(path.join(root, 'dist', 'index.js'), [], {
    cwd: root,
    execPath: process.execPath,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(config.serverPort),
      DATABASE_URL: databaseUrl,
      PGSSLMODE: 'disable',
      SESSION_SECRET: secret('session-secret'),
      ...cloud,
      OFFLINE_PC_LOCAL_MODE: config.entries ? 'entry' : 'read-only',
      ENABLE_SCHEDULERS: 'false',
      OFFLINE_PC_SYNC_ENABLED: '0',
    },
    stdio: ['ignore', 'ignore', log, 'ipc'],
  });
  fs.closeSync(log);
  return server;
}

/** True once the local server answers; false if it ends first. */
async function answers(url, child) {
  while (child.exitCode === null && child.signalCode === null) {
    try {
      await fetch(url);
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return false;
}

/** Resolves when the process has ended; one that ignores the request is ended after 5 seconds. */
function ended(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const force = setTimeout(() => child.kill('SIGKILL'), 5_000);
    child.once('exit', () => {
      clearTimeout(force);
      resolve();
    });
  });
}

module.exports = { answers, ended, forkAgent, forkServer, serverRoot };
