import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SHELL_REQUEST = 'fetch(new Request("/", { cache: "reload", credentials: "omit", redirect: "error" }))';
const GATED_SHELL_REQUEST = 'fetch(new Request("/", { cache: "reload", credentials: "include", redirect: "error" }))';
const ASSET_REQUEST = 'new Request(path, { credentials: "omit", redirect: "error" })';
const GATED_ASSET_REQUEST = 'new Request(path, { credentials: "include", redirect: "error" })';

function replaceOnce(source, expected, replacement) {
  const first = source.indexOf(expected);
  if (first < 0 || source.indexOf(expected, first + expected.length) >= 0) {
    throw new Error("OFFLINE_PHONE_PREVIEW_WORKER_CONTRACT_CHANGED");
  }
  return source.slice(0, first) + replacement + source.slice(first + expected.length);
}

export async function preparePhonePreviewAssets(sourceDirectory, targetDirectory) {
  const source = resolve(sourceDirectory);
  const target = resolve(targetDirectory);
  if (source === target) throw new Error("OFFLINE_PHONE_PREVIEW_ASSET_TARGET_MUST_BE_SEPARATE");
  const worker = await readFile(resolve(source, "sw.js"), "utf8");
  const transformed = replaceOnce(replaceOnce(worker, SHELL_REQUEST, GATED_SHELL_REQUEST), ASSET_REQUEST, GATED_ASSET_REQUEST);
  await rm(target, { recursive: true, force: true });
  await cp(source, target, { recursive: true });
  await writeFile(resolve(target, "sw.js"), transformed);
  return { source, target };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await preparePhonePreviewAssets(process.argv[2] || "dist/public", process.argv[3] || "dist/offline-phone-preview-public");
  process.stdout.write("prepared isolated offline phone preview assets\n");
}
