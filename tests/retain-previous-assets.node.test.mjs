import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { RETENTION_LIMITS, retainPreviousAssets, selectRetainedAssets } from "../scripts/lib/retainPreviousAssets.mjs";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const ORIGIN = "https://erp.example";
const hash = (text) => createHash("sha256").update(text).digest("hex");
const entry = (name, text, extra = {}) => ({ name, bytes: Buffer.byteLength(text), sha256: hash(text), ...extra });

async function withBuild(files, run) {
  const publicDir = await mkdtemp(path.join(tmpdir(), "erp-assets-"));
  try {
    await mkdir(path.join(publicDir, "assets"));
    for (const [name, text] of Object.entries(files)) await writeFile(path.join(publicDir, "assets", name), text);
    await run(publicDir);
  } finally {
    await rm(publicDir, { recursive: true, force: true });
  }
}

/** A running site that serves these files and, when given, this manifest. */
function site(manifestFiles, served) {
  const asked = [];
  const fetchImpl = async (url) => {
    const { pathname } = new URL(url);
    asked.push(pathname);
    if (pathname === "/asset-manifest.json") {
      return manifestFiles
        ? Response.json({ version: 1, files: manifestFiles })
        : new Response("<html></html>", { headers: { "content-type": "text/html" } });
    }
    const text = served[pathname.replace("/assets/", "")];
    return text === undefined ? new Response(null, { status: 404 }) : new Response(text);
  };
  return { asked, fetchImpl };
}

const readManifest = async (publicDir) =>
  JSON.parse(await readFile(path.join(publicDir, "asset-manifest.json"), "utf8"));

test("a new build keeps the files the running release no longer shares with it", async () => {
  await withBuild({ "same-aaaaaa.js": "same", "page-newnew.js": "new" }, async (publicDir) => {
    const old = [
      entry("same-aaaaaa.js", "same"),
      entry("page-oldold.js", "old"),
      entry("page-older1.js", "older", { retiredAt: NOW - DAY }),
      entry("page-toolat.js", "late", { retiredAt: NOW - 4 * DAY }),
      entry("page-change.js", "recorded"),
      entry("page-gone12.js", "gone"),
      { ...entry("x-aaaaaa.js", "evil"), name: "../server-aaaaaa.js" },
    ];
    const { asked, fetchImpl } = site(old, {
      "page-oldold.js": "old",
      "page-older1.js": "older",
      "page-change.js": "changed!",
    });
    const result = await retainPreviousAssets({ publicDir, origin: ORIGIN, now: NOW, fetchImpl, log: () => undefined });
    assert.deepEqual(result.retained.sort(), ["page-older1.js", "page-oldold.js"].sort());
    assert.deepEqual((await readdir(path.join(publicDir, "assets"))).sort(), [
      "page-newnew.js",
      "page-older1.js",
      "page-oldold.js",
      "same-aaaaaa.js",
    ]);
    assert.ok(!asked.some((pathname) => pathname.includes("server-") || pathname.includes("toolat")));
    const manifest = await readManifest(publicDir);
    const retiredAt = Object.fromEntries(manifest.files.map((file) => [file.name, file.retiredAt]));
    assert.deepEqual(retiredAt, {
      "page-newnew.js": undefined,
      "page-older1.js": NOW - DAY,
      "page-oldold.js": NOW,
      "same-aaaaaa.js": undefined,
    });
  });
});

test("a missing manifest, an unreachable site or no address never fails the build", async () => {
  const unreachable = async () => {
    throw new Error("connect ECONNREFUSED");
  };
  for (const [origin, fetchImpl] of [
    [ORIGIN, site(null, {}).fetchImpl],
    [ORIGIN, unreachable],
    [undefined, unreachable],
    ["http://erp.example", unreachable],
  ]) {
    await withBuild({ "page-newnew.js": "new" }, async (publicDir) => {
      const result = await retainPreviousAssets({ publicDir, origin, now: NOW, fetchImpl, log: () => undefined });
      assert.deepEqual(result, { current: 1, retained: [] });
      assert.deepEqual((await readManifest(publicDir)).files, [entry("page-newnew.js", "new")]);
    });
  }
});

test("the newest retired files win when the limits are reached", () => {
  const files = [1, 2, 3].map((age) => entry(`page-aaaaa${age}.js`, "12345", { retiredAt: NOW - age * 1000 }));
  const names = (limits) =>
    selectRetainedAssets([...files].reverse(), new Set(), NOW, { ...RETENTION_LIMITS, ...limits }).map(
      (file) => file.name
    );
  assert.deepEqual(names({ maxFiles: 2 }), ["page-aaaaa1.js", "page-aaaaa2.js"]);
  assert.deepEqual(names({ maxBytes: 9 }), ["page-aaaaa1.js"]);
});
