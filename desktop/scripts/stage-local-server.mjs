#!/usr/bin/env node
// Full offline mode (Phase A3b): stage the ERP server for the desktop app's
// local copy into desktop/build/erp-server. Run on the operating system you
// are building for (Windows or Mac): the embedded PostgreSQL binaries and the
// server's native packages are installed for that system.
//
//   npm run build            (repository root: builds dist/)
//   cd desktop && npm run stage:offline && npm run build:all   (or build:mac)

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EMBEDDED_POSTGRES = "embedded-postgres@18.6.0-beta.19";
const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(desktop, "..");
const out = path.join(desktop, "build", "erp-server");

if (!existsSync(path.join(repo, "dist", "index.js"))) {
  console.error("dist/index.js is missing: run `npm run build` in the repository root first.");
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const item of [
  "dist",
  "migrations",
  "scripts/db",
  "scripts/pc-sync",
  "server/fonts/loading-report",
  "server/lib/databaseSsl.mjs",
  "server/schema",
  // Imported by scripts/pc-sync/local/outbox.mjs; without them the sync agent cannot start.
  "server/edge/customerCreateEnvelope.mjs",
  "server/edge/ensureCloudEventSchema.mjs",
  "server/edge/pcRecordMap.mjs",
  "server/offline/pcLocal/peopleSessions.mjs",
  "server/offline/pcSync/tablePolicy.mjs",
  "config/pc-sync-table-policy.json",
  "package.json",
  "package-lock.json",
]) {
  cpSync(path.join(repo, item), path.join(out, item), { recursive: true });
}

const packageName = (specifier) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");

/** Packages imported by the source files copied as they are (sync agent, migration runner). */
function sourcePackages(directory) {
  return readdirSync(directory, { recursive: true })
    .filter((file) => file.endsWith(".mjs"))
    .flatMap((file) => [
      ...readFileSync(path.join(directory, file), "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"'.][^"']*)["']/g),
    ])
    .map((match) => packageName(match[1]));
}

/**
 * The packages this folder loads: the built server's, read from its build
 * report, and those of the copied source files. The rest of "dependencies" is
 * for building the screens, which are already in dist/, and would add tens of
 * thousands of files to every install.
 */
function serverPackages(dependencies) {
  const { outputs } = JSON.parse(readFileSync(path.join(out, "dist", "server-build-meta.json"), "utf8"));
  const loaded = new Set([
    ...Object.values(outputs)
      .flatMap((output) => output.imports)
      .filter((entry) => entry.external)
      .map((entry) => packageName(entry.path)),
    ...["scripts", "server"].flatMap((folder) => sourcePackages(path.join(out, folder))),
  ]);
  return Object.fromEntries(Object.entries(dependencies).filter(([name]) => loaded.has(name)));
}

const manifestPath = path.join(out, "package.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
manifest.dependencies = serverPackages(manifest.dependencies);
delete manifest.devDependencies;
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (args) => execFileSync(npm, args, { cwd: out, stdio: "inherit", shell: process.platform === "win32" });
// The lock file keeps the versions; `npm ci` would refuse the shorter package list.
run(["install", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"]);
run(["install", "--omit=dev", "--no-save", "--no-audit", "--no-fund", EMBEDDED_POSTGRES]);

// npm links the patched deepmerge (package.json overrides) to a path on this
// build machine; the user's PC needs the files themselves.
for (const holder of ["", "node_modules/puppeteer-extra-plugin-user-preferences"]) {
  const target = path.join(out, holder, "node_modules", "deepmerge");
  rmSync(target, { recursive: true, force: true });
  cpSync(path.join(repo, "vendor", "secure-deepmerge"), target, { recursive: true });
}

/** Links that lead nowhere or outside the staged folder: they would be broken on the user's PC. */
function brokenLinks(directory, root = realpathSync(directory)) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (!lstatSync(file).isSymbolicLink()) return entry.isDirectory() ? brokenLinks(file, root) : [];
    return existsSync(file) && realpathSync(file).startsWith(root + path.sep) ? [] : [file];
  });
}

const broken = brokenLinks(out);
if (broken.length) {
  console.error(`These links would be broken on the user's PC:\n${broken.join("\n")}`);
  process.exit(1);
}
console.log(`Staged ${out}`);
