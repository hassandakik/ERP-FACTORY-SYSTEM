#!/usr/bin/env node
/**
 * audit-client-api-urls.mjs
 *
 * API URLs belong in one place on the client: the endpoint registry in
 * client/src/lib/api/endpoints.ts, called through client/src/lib/api/request.ts.
 * This ratchet counts the raw API URL strings written anywhere else in the
 * client, per file: every string or template literal that starts with `/api/`
 * ("/api/…", '/api/…', `/api/…`), whether it is a request URL, a React Query
 * key or an invalidation prefix.
 *
 * A file may not gain one, and a file not in the baseline may have none, so a
 * new hard-coded URL fails. The baseline is the client-api-url-ratchet section
 * of config/ratchets.json and may only fall: after moving URLs onto the
 * registry, run with --update to lower it (it refuses to raise any count).
 *
 * Usage:
 *   node scripts/audit-client-api-urls.mjs            # check
 *   node scripts/audit-client-api-urls.mjs --update   # lower the baseline to the current counts
 *   node scripts/audit-client-api-urls.mjs --list     # print current counts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "client-api-url-ratchet";
const CLIENT_ROOT = "client/src";
const API_LAYER = "client/src/lib/api/";
const RAW_API_URL = /["'`]\/api\//g;

/** Number of raw API URL strings in one source text. */
export function countRawApiUrls(source) {
  return source.match(RAW_API_URL)?.length ?? 0;
}

function listSourceFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(projectRoot, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listSourceFiles(relative));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) files.push(relative);
  }
  return files;
}

/** { file: count } for every client file outside the API layer with at least one raw API URL. */
export function measureRawApiUrls() {
  const counts = {};
  for (const file of listSourceFiles(CLIENT_ROOT).sort()) {
    if (file.startsWith(API_LAYER)) continue;
    const count = countRawApiUrls(fs.readFileSync(path.join(projectRoot, file), "utf8"));
    if (count > 0) counts[file] = count;
  }
  return counts;
}

/** Files whose count rose above the baseline (a file missing from the baseline has a baseline of 0). */
export function compareRawApiUrls(current, baseline) {
  const regressions = [];
  for (const [file, count] of Object.entries(current)) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) regressions.push({ file, count, allowed });
  }
  return regressions;
}

export function totalRawApiUrls(counts) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

function main() {
  const current = measureRawApiUrls();
  if (process.argv.includes("--list")) {
    for (const [file, count] of Object.entries(current).sort(([, a], [, b]) => b - a)) console.log(`${count}\t${file}`);
  }
  const section = readRatchet(SECTION);
  const regressions = compareRawApiUrls(current, section.files);
  if (regressions.length > 0) {
    console.error(
      "Raw /api/ URL strings increased. Add the endpoint to client/src/lib/api/endpoints.ts and use API.<group>.<name>.path:"
    );
    for (const { file, count, allowed } of regressions) console.error(`- ${file}: ${count} (allowed ${allowed})`);
    process.exitCode = 1;
    return;
  }
  if (process.argv.includes("--update")) {
    writeRatchet(SECTION, { ...section, total: totalRawApiUrls(current), files: current });
    console.log(
      `Lowered the client API URL baseline to ${totalRawApiUrls(current)} strings in ${Object.keys(current).length} files.`
    );
    return;
  }
  console.log(
    `Raw client API URLs: ${totalRawApiUrls(current)} strings in ${Object.keys(current).length} files (baseline ${section.total}).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
