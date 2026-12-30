// Full offline mode (Phase A3b): the PC's local copy inside the desktop app.
//
// On by itself in every build that contains the ERP server, unless it was turned
// off in the menu ("enabled": false in <userData>/offline-pc.json) or this PC
// works in the office main PC's copy. The app starts, all bound to 127.0.0.1 only:
//   1. an embedded PostgreSQL in <userData>/pc-database,
//   2. the sync agent (scripts/pc-sync/local/run-agent.mjs), which builds the
//      schema from migrations/ and keeps the copy equal to the cloud,
//   3. the ERP server against that database with OFFLINE_PC_LOCAL_MODE=entry,
//      so work can be saved without internet ("entries": false: read-only).
// The person's ordinary sign-in in the window also signs the copy in (signIn).
// The window keeps using the cloud; when the cloud cannot be reached it opens
// the local copy instead of the offline page.
//
// Secrets (database password, session secret, cloud cookie) are stored with the
// operating system's protected storage (Electron safeStorage).

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { createCloudSignIn, everConnected } = require("./cloudSignIn");
const { hasRoomForCopy } = require("./diskSpace");
const { waitForInstaller } = require("./installerRunning");
const { startDatabase } = require("./localDatabase");
const { answers, ended, forkAgent, forkServer, serverRoot } = require("./processes");
const { parseSettings } = require("./settings");
const { createSyncState } = require("./syncState");
const { keepSecret, secret, userFile } = require("./userFiles");

/** Whether this build contains the local server at all. */
const bundled = () => fs.existsSync(path.join(serverRoot(), "dist", "index.js"));

function readConfig() {
  const file = userFile("offline-pc.json");
  return parseSettings(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "", { bundled: bundled() });
}

/** Changes some settings for the next start, keeping the others. */
function saveSettings(changes) {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(userFile("offline-pc.json"), "utf8"));
  } catch {
    // No settings yet.
  }
  fs.writeFileSync(userFile("offline-pc.json"), JSON.stringify({ ...saved, ...changes }, null, 2));
}

/** Runs `work` the first time; everyone who asks waits for that one run. */
function once(work) {
  let running = null;
  return () => (running = running || work());
}

/** One line of the sync process' output; null when it is not an event. */
function readEvent(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function sameOrigin(url, origin) {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

function createLocalMode({ cloudUrl, onStatus = () => {} }) {
  const config = readConfig();
  let database = null;
  let agent = null;
  let server = null;
  let ready = false;
  const sync = createSyncState();
  let stopping = false;
  // A sign-in while the database is still starting; kept in memory only.
  let signedInEarly = null;
  const cloudSignIn = createCloudSignIn({ config, saveSettings });

  const localUrl = `http://127.0.0.1:${config.serverPort}`;

  /** For both processes: the cloud, and the one key that seals people's cloud sessions on this PC. */
  const cloudSettings = once(() => ({ PC_SYNC_CLOUD_URL: cloudUrl, PC_LOCAL_PEOPLE_KEY: secret("people-key") }));

  function tell(command) {
    if (agent) agent.stdin.write(`${JSON.stringify(command)}\n`);
    return agent !== null;
  }

  function onAgentEvent(event, databaseUrl) {
    sync.take(event);
    cloudSignIn.take(event);
    if (event.event === "status" && event.copyComplete && !server) startServer(databaseUrl);
    onStatus(event);
  }

  function startAgent(databaseUrl) {
    agent = forkAgent(databaseUrl, cloudSettings());
    readline.createInterface({ input: agent.stdout }).on("line", (line) => {
      const event = readEvent(line);
      if (event) onAgentEvent(event, databaseUrl);
    });
    agent.on("exit", () => {
      agent = null;
      if (!stopping) sync.fail(sync.problem() || "PC_AGENT_STOPPED");
    });
    if (signedInEarly) tell(signedInEarly);
    signedInEarly = null;
  }

  function startServer(databaseUrl) {
    server = forkServer(databaseUrl, config, cloudSettings());
    // Ended by a signal, the app exits without stop(): do not leave the server running.
    const child = server;
    const endServer = () => child.kill("SIGKILL");
    process.once("exit", endServer);
    server.on("exit", () => {
      process.removeListener("exit", endServer);
      server = null;
      ready = false;
      // The next completed sync clears this and starts it again.
      if (!stopping) sync.fail("PC_LOCAL_SERVER_STOPPED");
    });
    answers(localUrl, child).then((up) => {
      if (!up || server !== child) return;
      ready = true;
      onStatus({ event: "ready" });
    });
  }

  return {
    available: bundled(),
    enabled: config.enabled,
    entries: config.entries,
    setEnabled: (enabled) => saveSettings({ enabled }),
    saveSettings,
    // The office main PC (officeMode.js).
    share: config.share,
    sharePort: config.sharePort,
    serverPort: config.serverPort,
    officePc: config.officePc,
    keepSecret,
    everConnected,
    takeSignInRequest: cloudSignIn.takeRequest,
    localUrl,
    isLocalUrl: (url) => sameOrigin(url, localUrl),
    /** True once the copy is complete and the local server answers. */
    ready: () => ready,
    status: sync.status,
    progress: sync.progress,
    problem: sync.problem,
    logFile: () => userFile("offline-pc.log"),
    async start() {
      if (!config.enabled) return;
      await waitForInstaller();
      if (stopping) return;
      if (!hasRoomForCopy(userFile("pc-database"))) {
        sync.fail("PC_DISK_SPACE_LOW");
        return;
      }
      try {
        startAgent(
          await startDatabase({
            password: secret("database-password"),
            port: config.databasePort,
            onCreated: (created) => (database = created),
          })
        );
      } catch (error) {
        sync.fail("PC_DATABASE_START_FAILED");
        fs.writeFileSync(
          userFile("offline-pc.log"),
          `The PC database did not start: ${String(error?.stack || error)}\n`
        );
        throw error;
      }
    },
    connect: (username, password) => tell({ cmd: "login", username, password }),
    /** Somebody signed in to the ERP in this window: the copy signs in as them too. */
    signIn(username, password) {
      if (!config.enabled || stopping) return;
      const command = { cmd: "signed-in", username, password };
      if (!tell(command)) signedInEarly = command;
    },
    decide(operationId, decision, mergeInto = null) {
      if (decision !== "approve" && decision !== "discard") return;
      const merge = decision === "approve" && Number.isSafeInteger(mergeInto) && mergeInto > 0 ? { mergeInto } : {};
      tell({ cmd: decision, operationId, ...merge });
    },
    syncNow: () => tell({ cmd: "sync" }),
    stop: once(async () => {
      stopping = true;
      tell({ cmd: "stop" });
      if (server) server.kill();
      // Both use the database and the server holds a port the next start needs.
      await Promise.all([ended(agent), ended(server)]);
      if (database) await database.stop().catch(() => undefined);
    }),
  };
}

module.exports = { createLocalMode, readConfig };
