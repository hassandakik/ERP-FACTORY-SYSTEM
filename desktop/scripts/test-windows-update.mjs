#!/usr/bin/env node
// Proves on Windows that an installed older version updates itself to the new
// one, before the new one is offered to anyone:
//   node scripts/test-windows-update.mjs <older installer> <folder with the new release> <new version>
//
// It installs the older version for the current user, turns the offline copy
// on, serves the new release from this machine, lets the app download it,
// closes the app, waits for the silent installation, and starts the new
// version on the same data. The app runs without administrator rights, as on a
// real PC (PostgreSQL refuses to run with them), and never reaches the live site.
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import builderConfig from "../electron-builder.config.js";

const [olderInstaller, releaseFolder, newVersion] = process.argv.slice(2);
const EXE = "DAKZO ERP + Factory.exe";
const DATABASE_PORT = 55439;
const work = mkdtempSync(path.join(tmpdir(), "erp-update-test-"));
const installed = path.join(work, "app");
const data = path.join(work, "data");
const exe = path.join(installed, EXE);
const log = (name) => (existsSync(path.join(data, name)) ? readFileSync(path.join(data, name), "utf8") : "");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, seconds, test) {
  const started = Date.now();
  while (Date.now() - started < seconds * 1000) {
    if (await test()) return console.log(`ok   ${what} (${Math.round((Date.now() - started) / 1000)} s)`);
    await pause(1_000);
  }
  throw new Error(`Not within ${seconds} s: ${what}`);
}

const versionOf = (file) =>
  existsSync(file)
    ? execFileSync("powershell", ["-NoProfile", "-Command", "(Get-Item -LiteralPath $env:FILE).VersionInfo.ProductVersion"], {
        env: { ...process.env, FILE: file },
      })
        .toString()
        .trim()
    : "";
const running = () => execFileSync("tasklist", ["/FI", `IMAGENAME eq ${EXE}`, "/NH"]).toString().includes("DAKZO ERP");
const setups = () => execFileSync("tasklist", ["/FI", "IMAGENAME eq DAKZO-Update*"]).toString().trim();
const databaseAnswers = () =>
  new Promise((resolve) => {
    const socket = net.connect(DATABASE_PORT, "127.0.0.1");
    socket.once("connect", () => resolve(true)).once("error", () => resolve(false));
    socket.once("connect", () => socket.destroy());
  });

/** Starts the app with an ordinary user's rights; the website's name leads nowhere. */
function startApp() {
  const script = path.join(work, "start.cmd");
  const args = `--user-data-dir="${data}" --host-resolver-rules="MAP *.hmdinternationalgroup.com ~NOTFOUND"`;
  writeFileSync(script, `@start "" "${exe}" ${args}\r\n`);
  execFileSync("runas", ["/trustlevel:0x20000", script], { stdio: "inherit" });
}

/** Asks the windows to close, as the X button does, until the app has ended. */
async function closeApp() {
  await until("the app closes", 90, async () => {
    if (!running()) return true;
    try {
      execFileSync("taskkill", ["/IM", EXE], { stdio: "ignore" });
    } catch {
      // A helper process without a window cannot be asked; it ends with the app.
    }
    return false;
  });
}

function serveRelease() {
  const server = createServer((req, res) => {
    // The published release keeps older versions, for downloading only the difference.
    const name = path.basename(new URL(req.url, "http://localhost").pathname);
    const file = [releaseFolder, path.dirname(olderInstaller)].map((folder) => path.join(folder, name)).find(existsSync);
    if (!file) return res.writeHead(404).end();
    const size = statSync(file).size;
    const range = /^bytes=(\d+)-(\d+)?$/.exec(req.headers.range ?? "");
    if (!range) {
      res.writeHead(200, { "content-length": size, "accept-ranges": "bytes" });
      return createReadStream(file).pipe(res);
    }
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}` });
    return createReadStream(file, { start, end }).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const server = await serveRelease();
try {
  mkdirSync(data);
  writeFileSync(path.join(data, "offline-pc.json"), JSON.stringify({ enabled: true }));
  // NSIS wants /D last and unquoted.
  execFileSync(path.resolve(olderInstaller), ["/S", "/currentuser", `/D=${installed}`], { windowsVerbatimArguments: true });
  await until("the older version is installed", 180, () => existsSync(exe));
  await pause(5_000);
  console.log(`     installed version: ${versionOf(exe)}`);
  const feed = path.join(installed, "resources", "app-update.yml");
  const real = readFileSync(feed, "utf8");
  const address = /^url: (\S+)$/m.exec(real)?.[1];
  if (address !== builderConfig.win.publish.url) throw new Error(`The app looks for updates at ${address}`);
  writeFileSync(feed, real.replace(address, `http://127.0.0.1:${server.address().port}/`));

  startApp();
  await until("the PC database starts", 180, databaseAnswers);
  await until("the new version is downloaded", 240, () => {
    if (/ error Error:/.test(log("updates.log"))) throw new Error("The app refused the new version");
    return /New version .* has been downloaded/.test(log("updates.log"));
  });
  if (log("updates.log").includes("fallback to full download")) throw new Error("The app downloaded everything again");
  const saved = /Full: .*/.exec(log("updates.log"));
  if (saved) console.log(`     ${saved[0]}`);
  // Only once the PC's copy has reported: until then the app does not know
  // whether the version fits the cloud's database.
  await until("the app offers to install it", 240, () => log("updates.log").includes(`Asking to install ${newVersion}`));
  await closeApp();
  await until("the new version is installed", 240, () => versionOf(exe).startsWith(newVersion));
  await pause(10_000);

  // As someone who opens the app again at once: the installer may still be copying.
  console.log(`     installer still running: ${setups().includes("DAKZO-Update")}`);
  startApp();
  await until("the PC database starts again after the update", 180, databaseAnswers);
  await until("the new version finds nothing newer", 60, () => log("updates.log").split("Checking for update").length > 2);
  await pause(20_000);
  if (!(await databaseAnswers())) throw new Error("The PC database stopped after the update");
  if (log("offline-pc.log").trim()) throw new Error("The sync process reported a problem");
  await closeApp();
  if (process.env.DAKZO_CERT_SHA256) {
    const { verify } = await import("../setup/signature.js").then((module) => module.default);
    await verify(path.join(installed, "Uninstall DAKZO ERP + Factory.exe"), process.env.DAKZO_CERT_SHA256);
  }
  console.log("The update works.");
} catch (error) {
  console.error(`${error.message}\ninstalled: ${versionOf(exe)}\n${setups()}\n--- updates.log\n${log("updates.log")}\n--- offline-pc.log\n${log("offline-pc.log")}`);
  process.exitCode = 1;
} finally {
  server.close();
  if (running()) execFileSync("taskkill", ["/F", "/T", "/IM", EXE], { stdio: "ignore" });
}
