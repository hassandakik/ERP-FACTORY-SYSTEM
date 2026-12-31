#!/usr/bin/env node
// Proves on Windows that the DAKZO setup installs the app and that the app can
// be removed again, before the setup is offered to anyone:
//   node scripts/test-windows-setup.mjs <DAKZO-Setup.exe> <version>
//
// It opens the setup's real window, presses "Install now" and follows the
// screens to the end. Pictures of them are kept in setup-pictures/.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import windows from "../setup/windows.js";

const [setup, version] = process.argv.slice(2);
const PORT = 9333;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, seconds, test) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const answer = await test();
    if (answer) {
      console.log(`ok   ${what}`);
      return answer;
    }
    await pause(1_000);
  }
  throw new Error(`Not within ${seconds} s: ${what}`);
}

/** The setup's page over Chromium's debugging port. */
async function connect() {
  const page = await until("the setup opens its window", 180, async () => {
    // Chromium's debugging port on this same machine; it has no HTTPS and nothing leaves the computer.
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
    const pages = await fetch(`http://127.0.0.1:${PORT}/json`).then(
      (answer) => answer.json(),
      () => []
    );
    return pages.find((entry) => entry.type === "page" && entry.url.endsWith("/index.html"));
  });
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let last = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const { id, result } = JSON.parse(data);
    waiting.get(id)?.(result);
    waiting.delete(id);
  };
  const send = (method, params) =>
    new Promise((resolve) => {
      waiting.set(++last, resolve);
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  return {
    close: () => socket.close(),
    read: async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value,
    async picture(name) {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(path.join("setup-pictures", `${name}.png`), Buffer.from(data, "base64"));
    },
  };
}

const press = (action) => `document.querySelector('[data-action="${action}"]').click()`;

async function install(page) {
  const title = () => page.read("document.querySelector('h1')?.textContent ?? ''");
  await until("the first screen offers to install", 60, async () => (await title()) === "Install ERP + Factory");
  await page.picture("1-welcome");
  const behind = await page.read("getComputedStyle(document.documentElement).backgroundColor");
  if (behind !== "rgb(255, 255, 255)") throw new Error(`The titles are dark and so is what is behind them: ${behind}`);
  await page.read(press("install"));
  await until("the progress screen shows", 30, async () => (await title()) === "Installing ERP + Factory");
  await page.picture("2-progress");
  const end = await until("the installation ends", 600, async () => {
    const now = await title();
    return now !== "Installing ERP + Factory" && now;
  });
  await page.picture("3-end");
  if (end !== "ERP + Factory is ready") throw new Error(`The setup ended with: ${end}`);
}

async function removeApp({ folder, scope }) {
  const uninstaller = path.join(folder, `Uninstall ${windows.product}.exe`);
  await windows.execute(uninstaller, { folder, scope, action: "uninstall" });
  await until("the app is removed", 120, () => !existsSync(uninstaller));
}

mkdirSync("setup-pictures", { recursive: true });
const opened = spawn(path.resolve(setup), [`--remote-debugging-port=${PORT}`], { stdio: "inherit" });
try {
  const page = await connect();
  await install(page);
  const found = await windows.detect(version);
  if (found.installed !== version) throw new Error(`Windows lists version ${found.installed || "none"}`);
  if (!existsSync(path.join(found.folder, `${windows.product}.exe`))) throw new Error("The app is missing");
  await page.read(press("close"));
  page.close();
  await removeApp(found);
  console.log("The setup works.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (opened.exitCode === null) {
    try {
      execFileSync("taskkill", ["/PID", String(opened.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      // It has closed by itself.
    }
  }
}
