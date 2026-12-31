const { app, dialog, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { createPanel } = require("./window");
const { verifierFor } = require("./signature");
const { detect, execute, product } = require("./windows");
const manifest = require("./payload.json");
const verify = verifierFor(manifest);
const folders = {};
let state,
  busy = false,
  cancelled = false,
  locked = false,
  ready = false;
const application = () => path.join(state.folder, product + ".exe");
async function browse(scope, win) {
  if (state.installed || busy || !Object.hasOwn(folders, scope)) throw Error("Invalid scope");
  const result = await dialog.showOpenDialog(win, { properties: ["openDirectory", "createDirectory"] });
  if (!result.canceled) folders[scope] = path.join(result.filePaths[0], "DAKZO");
  return folders[scope];
}
async function checkPayload(file, report) {
  const hash = createHash("sha256");
  const size = fs.statSync(file).size;
  let bytes = 0;
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 1024 * 1024 })) {
    if (cancelled) return;
    hash.update(chunk);
    bytes += chunk.length;
    report(Math.floor((bytes * 30) / size), "Verifying application files");
  }
  if (hash.digest("hex") !== manifest.sha256) throw Error("Invalid installation file");
  await verify(file, manifest.fingerprint);
}
async function remove(win) {
  const { response } = await dialog.showMessageBox(win, {
    type: "warning",
    message: "Uninstall ERP + Factory?",
    detail: "Your offline records will be kept.",
    buttons: ["Cancel", "Uninstall"],
    cancelId: 0,
    defaultId: 0,
  });
  if (response !== 1) return { cancelled: true };
  locked = true;
  const file = path.join(state.folder, "Uninstall " + product + ".exe");
  await verify(file, manifest.fingerprint);
  await execute(file, { ...state, action: "uninstall" });
  // NSIS can finish in a temporary child process after the parent exits.
  for (let i = 0; i < 120; i++) {
    if (!fs.existsSync(application()) && !fs.existsSync(file)) return { cancelled: false };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw Error("Uninstall did not complete");
}
async function install(options, win) {
  const report = (percent, stage) => win.webContents.send("dakzo:progress", { percent, stage, locked });
  const file = path.join(process.resourcesPath, "DAKZO-Update.exe");
  await checkPayload(file, report);
  if (cancelled) return { cancelled: true };
  locked = true;
  report(35, "Preparing installation");
  const timer = require("./copyProgress").monitor(state.folder, manifest.files, report);
  try {
    await execute(file, { ...state, shortcut: options.shortcut });
  } finally {
    clearInterval(timer);
  }
  report(90, "Checking installation");
  const actual = await detect(state.version);
  if (actual.installed !== state.version || actual.folder !== state.folder) throw Error("Unexpected installation");
  await verify(application(), manifest.fingerprint);
  ready = true;
  report(100, "Ready");
  return { cancelled: false };
}
function validateScope(options) {
  if (busy || !Object.hasOwn(folders, options.scope)) throw Error("Unavailable");
  if (state.installed && options.scope !== state.scope) throw Error("Cannot change installed scope");
  if (state.installed && state.installed.localeCompare(state.version, "en", { numeric: true }) > 0)
    throw Error("Newer version installed");
}
async function run(options, win) {
  validateScope(options);
  state.scope = options.scope;
  if (!state.installed) state.folder = folders[state.scope];
  busy = true;
  cancelled = false;
  try {
    if (options.action === "uninstall") return await remove(win);
    if (!state.installed && fs.existsSync(state.folder) && fs.readdirSync(state.folder).length)
      throw Error("Choose an empty folder");
    return await install(options, win);
  } finally {
    locked = false;
    busy = false;
  }
}
async function command(action, win) {
  if (action === "cancel" && !locked) cancelled = true;
  if (action === "close" && !busy) win.close();
  if (action === "notes")
    await shell.openExternal("https://github.com/hassandakik/ERP-FACTORY-SYSTEM/releases/tag/desktop-updates");
  if (action === "launch" && ready) {
    await verify(application(), manifest.fingerprint);
    if (await shell.openPath(application())) throw Error("Launch failed");
    win.close();
  }
}
async function start() {
  state = await detect(manifest.version);
  folders.user = state.user;
  folders.machine = state.machine;
  const win = createPanel(undefined, { init: () => state, command, browse, run });
  win.on("close", (e) => {
    if (busy) e.preventDefault();
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(start)
    .catch(() => {
      dialog.showErrorBox("DAKZO Systems", "Could not read the installed version.");
      app.quit();
    });
