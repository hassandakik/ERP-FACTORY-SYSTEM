// Full offline mode (Phase A3b): the PC's local copy inside the desktop app.
//
// Off unless turned on with Offline copy → Use this PC offline, which sets
// "enabled": true in <userData>/offline-pc.json. When on, the app
// starts, all bound to 127.0.0.1 only:
//   1. an embedded PostgreSQL in <userData>/pc-database,
//   2. the sync agent (scripts/pc-sync/local/run-agent.mjs), which builds the
//      schema from migrations/ and keeps the copy equal to the cloud,
//   3. the ERP server against that database with OFFLINE_PC_LOCAL_MODE=read-only.
// The window keeps using the cloud; when the cloud cannot be reached it opens
// the local copy instead of the offline page.
//
// Secrets (database password, session secret, cloud cookie) are stored with the
// operating system's protected storage (Electron safeStorage).

const { app, safeStorage } = require('electron');
const { fork } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { pathToFileURL } = require('url');
const { databaseOptions } = require('./databaseOptions');
const { stopLeftoverDatabase } = require('./leftoverDatabase');
const { waitForInstaller } = require('./installerRunning');

const DEFAULTS = { enabled: false, entries: false, databasePort: 55439, serverPort: 5179 };

const USER_FILE = /^[a-z0-9][a-z0-9-]{0,40}\.(json|bin)$|^pc-database$|^offline-pc\.log$/;

/** One of this app's own files (fixed names only) in the user-data folder. */
function userFile(name) {
  if (!USER_FILE.test(name)) throw new Error('Invalid offline-copy file name');
  return `${app.getPath('userData')}${path.sep}${name}`;
}

function readConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(userFile('offline-pc.json'), 'utf8'));
    return {
      enabled: parsed.enabled === true,
      // Phase B: offline entries (needs OFFLINE_BROWSER_SYNC_ENABLED=1 on the cloud).
      entries: parsed.enabled === true && parsed.entries === true,
      databasePort: Number.isInteger(parsed.databasePort) ? parsed.databasePort : DEFAULTS.databasePort,
      serverPort: Number.isInteger(parsed.serverPort) ? parsed.serverPort : DEFAULTS.serverPort,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Turn the local copy on or off for the next start, keeping the other settings. */
function writeEnabled(enabled) {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(userFile('offline-pc.json'), 'utf8'));
  } catch {
    // No settings yet.
  }
  fs.writeFileSync(userFile('offline-pc.json'), JSON.stringify({ ...saved, enabled }, null, 2));
}

/** A secret kept encrypted on disk; created on first use. */
function secret(name, create = () => crypto.randomBytes(32).toString('hex')) {
  const file = userFile(`${name}.bin`);
  if (fs.existsSync(file) && safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(fs.readFileSync(file));
  }
  const value = create();
  if (value && safeStorage.isEncryptionAvailable()) fs.writeFileSync(file, safeStorage.encryptString(value));
  return value;
}

function saveSecret(name, value) {
  if (!safeStorage.isEncryptionAvailable()) return;
  fs.writeFileSync(userFile(`${name}.bin`), safeStorage.encryptString(value));
}

/** Where the bundled ERP server lives (staged by desktop/scripts/stage-local-server.mjs). */
function serverRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'erp-server')
    : path.join(__dirname, '..', 'build', 'erp-server');
}

/** The sync process; what it writes to stderr goes to offline-pc.log. */
function forkAgent(databaseUrl, cloudUrl) {
  const root = serverRoot();
  const log = fs.openSync(userFile('offline-pc.log'), 'w');
  const agent = fork(path.join(root, 'scripts', 'pc-sync', 'local', 'run-agent.mjs'), [], {
    cwd: root,
    execPath: process.execPath,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PC_LOCAL_DATABASE_URL: databaseUrl,
      PC_SYNC_CLOUD_URL: cloudUrl,
      PC_SYNC_COOKIE: secret('cloud-cookie', () => '') || '',
    },
    stdio: ['pipe', 'pipe', log, 'ipc'],
  });
  fs.closeSync(log);
  return agent;
}

/** The ERP server on the PC's own database; its errors go to offline-pc.log too. */
function forkServer(databaseUrl, config) {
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

/** Runs `work` the first time; everyone who asks waits for that one run. */
function once(work) {
  let running = null;
  return () => (running = running || work());
}

function createLocalMode({ cloudUrl, onStatus = () => {} }) {
  const config = readConfig();
  let database = null;
  let agent = null;
  let server = null;
  let ready = false;
  let lastStatus = null;
  let problem = null;
  let stopping = false;

  const localUrl = `http://127.0.0.1:${config.serverPort}`;

  async function startDatabase(password) {
    // Staged next to the server for this operating system (stage-local-server.mjs).
    const entry = path.join(serverRoot(), 'node_modules', 'embedded-postgres', 'dist', 'index.js');
    const { default: EmbeddedPostgres } = await import(pathToFileURL(entry).href);
    const dataDir = userFile('pc-database');
    database = new EmbeddedPostgres(databaseOptions({ databaseDir: dataDir, password, port: config.databasePort }));
    await stopLeftoverDatabase({ dataDir, port: config.databasePort, serverRoot: serverRoot() });
    if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) await database.initialise();
    await database.start();
    const client = database.getPgClient();
    await client.connect();
    try {
      const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = 'erp_pc'");
      if (exists.rowCount === 0) await database.createDatabase('erp_pc');
    } finally {
      await client.end();
    }
    return `postgresql://postgres:${encodeURIComponent(password)}@127.0.0.1:${config.databasePort}/erp_pc`;
  }

  function startAgent(databaseUrl) {
    agent = forkAgent(databaseUrl, cloudUrl);
    readline.createInterface({ input: agent.stdout }).on('line', (line) => {
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        return;
      }
      if (event.event === 'cookie' && typeof event.cookie === 'string') saveSecret('cloud-cookie', event.cookie);
      if (event.event === 'error') problem = event.code || 'PC_AGENT_SYNC_FAILED';
      if (event.event === 'status') {
        if (event.report) problem = null;
        lastStatus = event;
        if (event.copyComplete && !server) startServer(databaseUrl);
      }
      onStatus(event);
    });
    agent.on('exit', () => {
      agent = null;
      if (!stopping) problem = problem || 'PC_AGENT_STOPPED';
    });
  }

  function startServer(databaseUrl) {
    server = forkServer(databaseUrl, config);
    // Ended by a signal, the app exits without stop(): do not leave the server running.
    const child = server;
    const endServer = () => child.kill('SIGKILL');
    process.once('exit', endServer);
    server.on('exit', () => {
      process.removeListener('exit', endServer);
      server = null;
      ready = false;
      // The next completed sync clears this and starts it again.
      if (!stopping) problem = 'PC_LOCAL_SERVER_STOPPED';
    });
    answers(localUrl, child).then((up) => {
      if (!up || server !== child) return;
      ready = true;
      onStatus({ event: 'ready' });
    });
  }

  return {
    /** Whether this build contains the local server at all. */
    available: fs.existsSync(path.join(serverRoot(), 'dist', 'index.js')),
    enabled: config.enabled,
    entries: config.entries,
    setEnabled: writeEnabled,
    localUrl,
    isLocalUrl(url) {
      try {
        return new URL(url).origin === localUrl;
      } catch {
        return false;
      }
    },
    /** True once the copy is complete and the local server answers. */
    ready: () => ready,
    status: () => lastStatus,
    /** The code of the last failure since a sync last succeeded, or null. */
    problem: () => problem,
    logFile: () => userFile('offline-pc.log'),
    async start() {
      if (!config.enabled) return;
      await waitForInstaller();
      if (stopping) return;
      try {
        startAgent(await startDatabase(secret('database-password')));
      } catch (error) {
        problem = 'PC_DATABASE_START_FAILED';
        fs.writeFileSync(userFile('offline-pc.log'), `The PC database did not start: ${String(error?.stack || error)}\n`);
        throw error;
      }
    },
    connect(username, password) {
      if (!agent) return false;
      agent.stdin.write(`${JSON.stringify({ cmd: 'login', username, password })}\n`);
      return true;
    },
    decide(operationId, decision, mergeInto = null) {
      if (!agent || (decision !== 'approve' && decision !== 'discard')) return;
      const merge = decision === 'approve' && Number.isSafeInteger(mergeInto) && mergeInto > 0 ? { mergeInto } : {};
      agent.stdin.write(`${JSON.stringify({ cmd: decision, operationId, ...merge })}\n`);
    },
    syncNow() {
      if (agent) agent.stdin.write(`${JSON.stringify({ cmd: 'sync' })}\n`);
    },
    stop: once(async () => {
      stopping = true;
      if (agent) agent.stdin.write(`${JSON.stringify({ cmd: 'stop' })}\n`);
      if (server) server.kill();
      // Both use the database and the server holds a port the next start needs.
      await Promise.all([ended(agent), ended(server)]);
      if (database) await database.stop().catch(() => undefined);
    }),
  };
}

module.exports = { createLocalMode, readConfig };
