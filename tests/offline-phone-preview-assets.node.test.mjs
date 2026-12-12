import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { preparePhonePreviewAssets } from "../deploy/offline-browser-pilot/prepareAssets.mjs";

const worker = `const untouched = { credentials: "omit" };
async function prepareOfflineShell({ entry, assets }) {
  const shell = await fetch(new Request("/", { cache: "reload", credentials: "omit", redirect: "error" }));
  await cache.addAll(paths.map((path) => new Request(path, { credentials: "omit", redirect: "error" })));
}`;

test("pilot asset preparation changes only the copied shell requests to include the gate cookie", async () => {
  const directory = await mkdtemp(join(tmpdir(), "offline-phone-assets-"));
  const source = join(directory, "source");
  const target = join(directory, "target");
  try {
    await mkdir(source);
    await writeFile(join(source, "sw.js"), worker);
    await writeFile(join(source, "index.html"), "<title>unchanged</title>");
    await preparePhonePreviewAssets(source, target);
    const transformed = await readFile(join(target, "sw.js"), "utf8");
    assert.match(transformed, /cache: "reload", credentials: "include", redirect: "error"/);
    assert.match(transformed, /new Request\(path, \{ credentials: "include", redirect: "error" \}\)/);
    assert.match(transformed, /const untouched = \{ credentials: "omit" \}/);
    assert.equal(await readFile(join(target, "index.html"), "utf8"), "<title>unchanged</title>");
    assert.equal(await readFile(join(source, "sw.js"), "utf8"), worker);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("pilot asset preparation fails closed when the expected worker contract changes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "offline-phone-assets-"));
  const source = join(directory, "source");
  try {
    await mkdir(source);
    await writeFile(join(source, "sw.js"), "self.addEventListener('fetch', () => {});");
    await assert.rejects(() => preparePhonePreviewAssets(source, join(directory, "target")), /OFFLINE_PHONE_PREVIEW_WORKER_CONTRACT_CHANGED/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
