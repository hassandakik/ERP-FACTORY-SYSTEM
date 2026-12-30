import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Keep the previous releases' hashed files in a new build.
 *
 * Every deploy starts from an empty container, so the files an open tab still
 * refers to used to disappear with each release: the next page it opened
 * answered 404 and the tab had to reload itself. Each build now publishes
 * asset-manifest.json, and the next build copies the files that release no
 * longer produces from the running site, for a few days.
 *
 * The build machine's cache holds a copy of the last build's files, so only a
 * file missing from it is downloaded. Without that, every deploy pulled over a
 * thousand files (about 23 MB) out of the running site.
 *
 * This is best effort and must never fail a build: anything missing, slow or
 * different from its recorded hash is left out, which is how it worked before.
 */
export const ASSET_MANIFEST = "asset-manifest.json";
export const RETENTION_LIMITS = {
  maxAgeMs: 3 * 24 * 60 * 60 * 1000,
  maxFiles: 4000,
  maxBytes: 80 * 1024 * 1024,
  requestTimeoutMs: 10_000,
  totalTimeoutMs: 60_000,
  concurrency: 16,
};

const HASHED_ASSET_NAME = /^[A-Za-z0-9_.@$~-]+-[A-Za-z0-9_-]{6,}\.(?:js|css|woff2?|ttf|png|jpe?g|webp|svg|ico)$/;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function isManifestFile(file) {
  return (
    HASHED_ASSET_NAME.test(file?.name ?? "") &&
    /^[0-9a-f]{64}$/.test(file.sha256 ?? "") &&
    Number.isSafeInteger(file.bytes) &&
    file.bytes >= 0 &&
    (file.retiredAt === undefined || Number.isSafeInteger(file.retiredAt))
  );
}

async function describeCurrentAssets(assetsDir) {
  const names = (await readdir(assetsDir, { withFileTypes: true })).filter((entry) => entry.isFile());
  return Promise.all(
    names.map(async ({ name }) => {
      const bytes = await readFile(path.join(assetsDir, name));
      return { name, bytes: bytes.length, sha256: sha256(bytes) };
    })
  );
}

async function readPreviousManifest(origin, fetchImpl, signal) {
  const response = await fetchImpl(`${origin}/${ASSET_MANIFEST}`, { signal, cache: "no-store" });
  // A release from before this file existed answers with the app's HTML page.
  if (!response.ok || !(response.headers.get("content-type") ?? "").includes("application/json")) return [];
  const manifest = await response.json();
  return manifest?.version === 1 && Array.isArray(manifest.files) ? manifest.files.filter(isManifestFile) : [];
}

/** The retired files to keep, most recently retired first, within the limits. */
export function selectRetainedAssets(previousFiles, currentNames, now, limits = RETENTION_LIMITS) {
  const candidates = previousFiles
    .filter((file) => !currentNames.has(file.name))
    .map((file) => ({ ...file, retiredAt: file.retiredAt ?? now }))
    .filter((file) => now - file.retiredAt <= limits.maxAgeMs)
    .sort((left, right) => right.retiredAt - left.retiredAt);
  const kept = [];
  let bytes = 0;
  for (const file of candidates) {
    if (kept.length >= limits.maxFiles || bytes + file.bytes > limits.maxBytes) break;
    bytes += file.bytes;
    kept.push(file);
  }
  return kept;
}

const matchesRecord = (file, bytes) => bytes.length === file.bytes && sha256(bytes) === file.sha256;

/** The file from the build cache, or null when there is no exact copy. */
async function readCachedAsset(file, cacheDir) {
  if (!cacheDir) return null;
  const bytes = await readFile(path.join(cacheDir, file.name)).catch(() => null);
  return bytes && matchesRecord(file, bytes) ? bytes : null;
}

async function copyAsset(file, { assetsDir, cacheDir, origin, fetchImpl, signal, limits }) {
  try {
    const cached = await readCachedAsset(file, cacheDir);
    if (cached) {
      await writeFile(path.join(assetsDir, file.name), cached, { flag: "wx" });
      return "cache";
    }
    const response = await fetchImpl(`${origin}/assets/${file.name}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(limits.requestTimeoutMs)]),
    });
    if (!response.ok) return false;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!matchesRecord(file, bytes)) return false;
    await writeFile(path.join(assetsDir, file.name), bytes, { flag: "wx" });
    return "site";
  } catch {
    return false;
  }
}

async function copyRetainedAssets(files, context) {
  const copied = [];
  let downloaded = 0;
  const queue = [...files];
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      if (context.signal.aborted) return;
      const source = await copyAsset(file, context);
      if (source) copied.push(file);
      if (source === "site") downloaded += 1;
    }
  };
  await Promise.all(Array.from({ length: context.limits.concurrency }, worker));
  return { copied, downloaded };
}

/** Leave exactly this build's files in the cache for the next build. */
async function refreshCache(files, assetsDir, cacheDir) {
  await mkdir(cacheDir, { recursive: true });
  const wanted = new Set(files.map((file) => file.name));
  const cached = new Set(await readdir(cacheDir));
  for (const name of cached) {
    if (!wanted.has(name)) await rm(path.join(cacheDir, name), { recursive: true, force: true });
  }
  for (const { name } of files) await copyFile(path.join(assetsDir, name), path.join(cacheDir, name));
}

export async function retainPreviousAssets({
  publicDir,
  origin,
  cacheDir,
  now = Date.now(),
  fetchImpl = fetch,
  limits = RETENTION_LIMITS,
  log = console.log,
}) {
  const assetsDir = path.join(publicDir, "assets");
  const current = await describeCurrentAssets(assetsDir);
  let retained = [];
  if (origin?.startsWith("https://")) {
    const signal = AbortSignal.timeout(limits.totalTimeoutMs);
    try {
      const siteOrigin = new URL(origin).origin;
      const previous = await readPreviousManifest(siteOrigin, fetchImpl, signal);
      const wanted = selectRetainedAssets(previous, new Set(current.map((file) => file.name)), now, limits);
      const context = { assetsDir, cacheDir, origin: siteOrigin, fetchImpl, signal, limits };
      const { copied, downloaded } = await copyRetainedAssets(wanted, context);
      retained = copied;
      log(
        `[build] previous assets: kept ${retained.length} of ${wanted.length} from earlier releases (${downloaded} downloaded)`
      );
    } catch (error) {
      log(`[build] previous assets: skipped (${error instanceof Error ? error.message : String(error)})`);
    }
  } else {
    log("[build] previous assets: skipped (no site address)");
  }
  const files = [...current, ...retained].sort((left, right) => left.name.localeCompare(right.name));
  await writeFile(path.join(publicDir, ASSET_MANIFEST), JSON.stringify({ version: 1, files }));
  if (cacheDir) {
    await refreshCache(files, assetsDir, cacheDir).catch((error) =>
      log(`[build] previous assets: cache not saved (${error instanceof Error ? error.message : String(error)})`)
    );
  }
  return { current: current.length, retained: retained.map((file) => file.name) };
}
