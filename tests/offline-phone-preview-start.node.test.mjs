import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { hashAccessPassword } from "../deploy/offline-browser-pilot/phonePreviewServer.mjs";

const startScript = resolve("deploy/offline-browser-pilot/start.mjs");

async function availablePort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("OFFLINE_PHONE_PREVIEW_TEST_PORT_MISSING");
  await new Promise((resolveClose) => server.close(resolveClose));
  return address.port;
}

test("the deployment start wrapper derives gated assets before listening", async () => {
  const directory = await mkdtemp(join(tmpdir(), "offline-phone-preview-start-"));
  const source = join(directory, "dist/public");
  const target = join(directory, "dist/gated");
  const port = await availablePort();
  let child;
  try {
    await mkdir(source, { recursive: true });
    await writeFile(join(source, "index.html"), "<!doctype html><title>preview fixture</title>");
    await writeFile(join(source, "sw.js"), `async function prepareOfflineShell() {
  const shell = await fetch(new Request("/", { cache: "reload", credentials: "omit", redirect: "error" }));
  await cache.addAll(paths.map((path) => new Request(path, { credentials: "omit", redirect: "error" })));
}`);
    const accessHash = await hashAccessPassword("local-dummy-start-password", Buffer.alloc(16, 9));
    const environment = { ...process.env };
    for (const key of ["DATABASE_URL", "PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD"]) delete environment[key];
    Object.assign(environment, {
      PORT: String(port),
      OFFLINE_PILOT_PUBLIC_ROOT: target,
      OFFLINE_PILOT_ISOLATED: "1",
      OFFLINE_PILOT_ACCESS_HASH: accessHash,
      OFFLINE_PILOT_COOKIE_SECRET: "local-dummy-start-cookie-secret-value",
      VITE_OFFLINE_PAGE_READS_ENABLED: "1",
      OFFLINE_BROWSER_PAGE_READS_ENABLED: "1",
      VITE_OFFLINE_POS_CASH_ENABLED: "0",
      OFFLINE_BROWSER_SYNC_ENABLED: "0",
      ENABLE_SCHEDULERS: "false",
    });
    child = spawn(process.execPath, [startScript], { cwd: directory, env: environment, stdio: ["ignore", "pipe", "pipe"] });
    await new Promise((resolveReady, reject) => {
      const timeout = setTimeout(() => reject(new Error("OFFLINE_PHONE_PREVIEW_START_TIMEOUT")), 10_000);
      child.once("exit", (code) => {
        clearTimeout(timeout);
        reject(new Error(`OFFLINE_PHONE_PREVIEW_START_EXITED:${code}`));
      });
      child.stdout.on("data", (chunk) => {
        if (String(chunk).includes("synthetic offline phone preview listening")) {
          clearTimeout(timeout);
          resolveReady();
        }
      });
    });
    const health = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
    assert.deepEqual(await health.json(), { ready: true, synthetic: true, version: "offline-30-screen-preview-v1" });
    const worker = await readFile(join(target, "sw.js"), "utf8");
    assert.match(worker, /credentials: "include"/);
    assert.doesNotMatch(worker, /new Request\("\/", \{ cache: "reload", credentials: "omit"/);
  } finally {
    if (child && child.exitCode === null) {
      child.kill("SIGTERM");
      await new Promise((resolveExit) => child.once("exit", resolveExit));
    }
    await rm(directory, { recursive: true, force: true });
  }
});
