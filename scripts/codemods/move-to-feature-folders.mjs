#!/usr/bin/env node
/**
 * Feature-folder move codemod (system audit 2026-12-09 item 4.3).
 *
 *   node scripts/codemods/move-to-feature-folders.mjs plan <dir> [--out <map.json>]
 *        [--strip-prefix Factory] [--move-singletons] [--options <options.json>]
 *     options.json: { "names": { "<file name>": "<folder>" },
 *                     "merge": [["<entry file name>", ...], ...],
 *                     "external": ["<sub-folder that is its own domain>", ...],
 *                     "hubs": ["<composition root whose imports are entries>", ...],
 *                     "place": { "<file name>": "<folder>" },
 *                     "prefixPlace": { "<file name prefix>": "<folder>" },  // for files that would stay
 *                     "subfolderOwners": true,  // files only a sub-folder uses join it
 *                     "stripSuffixes": ["Routes"] }  // dropped from new folder names
 *     Groups the direct files of <dir> into feature folders using the import
 *     graph (see lib/featureGrouping.mjs) and writes a move map
 *     { "moves": { "<from>": "<to>" }, ... } for review.
 *
 *   node scripts/codemods/move-to-feature-folders.mjs apply <map.json> [--dry-run]
 *     Moves every file with `git mv` and rewrites, across the repo:
 *       - every module specifier literal in code files (relative, `@/`,
 *         `@shared/`; imports, re-exports, dynamic import(), require(),
 *         vi.mock(), new URL(), fs paths) that resolves to a moved file or
 *         sits in a moved file, keeping its form (alias/relative, extension,
 *         `.js` for `.ts`, directory index);
 *       - repo-path keys in data and docs (config/ratchets.json,
 *         coverage-thresholds.json, manifests, allowlists, tests/*.json,
 *         scripts/audit-* path lists, docs links...).
 *     Folder-bucketed baselines (i18n-raw-literals) carry each moved file's
 *     count to its new bucket (lib/ratchetBuckets.mjs).
 *     Refuses moves that change a path-keyed classification (i18n module
 *     patterns, pages/components/routes audit scopes; lib/pathClassifiers.mjs).
 *     .github/ and artifacts/ are not edited, so files named in .github are
 *     never moved (the plan step pins them; apply refuses them).
 *
 *   node scripts/codemods/move-to-feature-folders.mjs check
 *     Lists import/require/vi.mock specifiers (relative or aliased) that do not
 *     resolve to a tracked file, and split fragments (`// Extracted from ./X`)
 *     whose original is not in their folder. Run before and after a batch:
 *     neither list may grow.
 *
 * After `apply`, regenerate the raw-SQL register:
 *   node scripts/verify-raw-sql-allowlist.mjs --write-register
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { planDirectory } from "./lib/featureGrouping.mjs";
import {
  GRAPH_ROOTS,
  ROOT,
  SCANNED_FILE,
  buildImportGraph,
  buildSpecifier,
  createResolver,
  extractedFrom,
  inRoots,
  listTrackedFiles,
  scanSpecifiers,
} from "./lib/moduleGraph.mjs";
import { classificationChanges, createClassifier } from "./lib/pathClassifiers.mjs";
import { buildPathKeyMap, isPathKeyFile, rewritePathKeys } from "./lib/pathKeyRewrite.mjs";
import { applyI18nTransfers, measureI18nTransfers } from "./lib/ratchetBuckets.mjs";
import { RAW_SQL_ALLOWLIST, rekeyRawSqlAllowlist } from "./lib/rawSqlRekey.mjs";

const posix = path.posix;

function arg(args, name, fallback = null) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : fallback;
}

/** Files named in .github workflows/config: they cannot be moved here. */
export function pinnedByGithub(files) {
  const text = files
    .filter((file) => file.startsWith(".github/"))
    .map((file) => fs.readFileSync(path.join(ROOT, file), "utf8"))
    .join("\n");
  return new Set(files.filter((file) => !file.startsWith(".github/") && text.includes(file)));
}

function plan(args) {
  const dir = args[0].replace(/\/+$/, "");
  const files = listTrackedFiles();
  const graph = buildImportGraph(files, GRAPH_ROOTS);
  const optionsFile = arg(args, "--options");
  const extra = optionsFile ? JSON.parse(fs.readFileSync(optionsFile, "utf8")) : {};
  const result = planDirectory(dir, files, graph, {
    pinned: pinnedByGithub(files),
    stripPrefixes: [...(arg(args, "--strip-prefix", "") || "").split(",").filter(Boolean), ...(extra.stripPrefixes ?? [])],
    keepSingletons: !args.includes("--move-singletons"),
    names: extra.names ?? {},
    merge: extra.merge ?? [],
    external: extra.external ?? [],
    hubs: extra.hubs ?? [],
    place: extra.place ?? {},
    prefixPlace: extra.prefixPlace ?? {},
    subfolderOwners: Boolean(extra.subfolderOwners),
    stripSuffixes: extra.stripSuffixes ?? [],
    reclassifies: createClassifier(),
  });
  const out = {
    directory: dir,
    generatedBy: "scripts/codemods/move-to-feature-folders.mjs plan",
    features: result.features,
    kept: result.kept.sort(),
    moves: Object.fromEntries(Object.entries(result.moves).sort()),
  };
  for (const change of classificationChanges(out.moves)) console.error(`RECLASSIFIED ${change.from} -> ${change.to}: ${change.reason}`);
  const json = JSON.stringify(out, null, 2) + "\n";
  const outFile = arg(args, "--out");
  if (outFile) fs.writeFileSync(outFile, json);
  else process.stdout.write(json);
  const direct = files.filter((file) => posix.dirname(file) === dir).length;
  console.error(
    `${dir}: ${direct} direct files -> ${direct - Object.keys(result.moves).length} stay, ` +
      `${result.features.length} feature folders, ${result.shared.length} shared`,
  );
}

function apply(args) {
  const mapFile = args[0];
  const dryRun = args.includes("--dry-run");
  const raw = JSON.parse(fs.readFileSync(mapFile, "utf8"));
  const moves = raw.moves ?? raw;
  const files = listTrackedFiles();
  const fileSet = new Set(files);
  const pinned = pinnedByGithub(files);
  for (const [from, to] of Object.entries(moves)) {
    if (!fileSet.has(from)) throw new Error(`not a tracked file: ${from}`);
    if (fileSet.has(to) && !moves[to]) throw new Error(`destination exists: ${to}`);
    if (pinned.has(from)) throw new Error(`named in .github, cannot move: ${from}`);
  }
  const reclassified = classificationChanges(moves);
  if (reclassified.length && !args.includes("--allow-reclassify")) {
    for (const change of reclassified) console.error(`RECLASSIFIED ${change.from} -> ${change.to}: ${change.reason}`);
    throw new Error("moves change a path-keyed classification (rename the folder, or pass --allow-reclassify)");
  }
  const destinations = Object.values(moves);
  if (new Set(destinations).size !== destinations.length) throw new Error("two files move to the same path");

  const resolve = createResolver(fileSet);
  const moved = (file) => moves[file] ?? file;
  const keyMap = buildPathKeyMap(moves, files);
  const edits = new Map();
  let specifierEdits = 0;
  let keyEdits = 0;
  for (const file of files) {
    const isCode = SCANNED_FILE.test(file) && inRoots(file, GRAPH_ROOTS);
    if (!isCode && !isPathKeyFile(file)) continue;
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    if (source.includes("\0")) continue;
    let text = source;
    if (isCode) {
      const found = scanSpecifiers(file, source, resolve);
      let out = "";
      let last = 0;
      for (const { spec, start, end, resolution } of found) {
        if (!moves[resolution.target] && !moves[file]) continue;
        const next = buildSpecifier(moved(file), moved(resolution.target), resolution);
        if (next === spec) continue;
        out += source.slice(last, start) + next;
        last = end;
        specifierEdits++;
      }
      text = out + source.slice(last);
    }
    if (isPathKeyFile(file)) {
      const result = rewritePathKeys(text, keyMap);
      text = result.text;
      keyEdits += result.count;
    }
    if (text !== source) edits.set(file, text);
  }
  console.log(`${Object.keys(moves).length} moves, ${specifierEdits} specifier edits, ${keyEdits} path-key edits in ${edits.size} files`);
  if (dryRun) {
    for (const file of [...edits.keys()].sort()) console.log(`  edit ${file}`);
    return;
  }
  const i18nTransfers = measureI18nTransfers(moves);
  for (const [from, to] of Object.entries(moves)) {
    fs.mkdirSync(path.join(ROOT, posix.dirname(to)), { recursive: true });
    execFileSync("git", ["mv", from, to], { cwd: ROOT });
  }
  for (const [file, text] of edits) {
    const target = moved(file);
    fs.writeFileSync(path.join(ROOT, target), text);
  }
  const carried = applyI18nTransfers(i18nTransfers);
  if (carried) console.log(`i18n-raw-literals: carried ${carried} literal(s) to their files' new buckets`);
  const rekeyed = rekeyRawSqlAllowlist(moves);
  if (rekeyed) console.log(`raw SQL allowlist: re-keyed ${rekeyed} approval(s) to their sites' new fingerprints`);
  execFileSync("git", ["add", "-A", "--", ...new Set([...edits.keys()].map(moved)), "config/ratchets.json", RAW_SQL_ALLOWLIST], { cwd: ROOT });
}

const IMPORT_POSITION = /(?:@import\s+(?:url\()?|\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bvi\.(?:mock|doMock|unmock|importActual)\s*\(\s*)(["'])((?:\.\.?\/|@\/|@shared\/)[^"'\n]*)\1/g;

function check() {
  const files = listTrackedFiles();
  const resolve = createResolver(new Set(files));
  const broken = [];
  for (const file of files) {
    if (!SCANNED_FILE.test(file) || !inRoots(file, GRAPH_ROOTS)) continue;
    const source = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const match of source.matchAll(IMPORT_POSITION)) {
      if (!resolve(file, match[2])) broken.push(`${file}: ${match[2]}`);
    }
  }
  for (const line of broken.sort()) console.log(line);
  console.error(`${broken.length} unresolved specifiers`);
  const fileSet = new Set(files);
  const orphans = files.filter((file) => /\.(?:[cm]?[jt]sx?|css)$/.test(file) && extractedFrom(file) && !fileSet.has(extractedFrom(file)));
  for (const file of orphans) console.log(`${file}: extracted from ${extractedFrom(file)} (not in this folder)`);
  console.error(`${orphans.length} split fragments whose original is not in their folder`);
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "plan" && rest[0]) plan(rest);
else if (mode === "apply" && rest[0]) apply(rest);
else if (mode === "check") check();
else {
  console.error("usage: move-to-feature-folders.mjs plan <dir> [--out map.json] | apply <map.json> [--dry-run]");
  process.exit(2);
}
