#!/usr/bin/env node
/**
 * audit-unbounded-list-endpoints.mjs
 *
 * Lists the GET handlers under server/routes that return an array read with
 * select() and no LIMIT (system audit BP-05: "155 unbounded list endpoints"),
 * with the same block heuristic as scripts/audit-heavy-list-endpoints.mjs. A
 * handler counts as bounded when its block has a LIMIT/.limit( or answers
 * through server/lib/sqlListPage.ts (sendBoundedList, sendLegacyListPage,
 * sendStructuredListPage).
 *
 * The remaining endpoints are the unbounded-list-endpoints section of
 * config/ratchets.json. The list may only shrink: a new unbounded endpoint
 * fails, and after bounding one run with --update to drop it (it refuses to
 * add an entry).
 *
 * Usage:
 *   node scripts/audit-unbounded-list-endpoints.mjs            # check
 *   node scripts/audit-unbounded-list-endpoints.mjs --update   # drop bounded endpoints from the baseline
 *   node scripts/audit-unbounded-list-endpoints.mjs --list     # print the current list
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "unbounded-list-endpoints";
const ROUTES_ROOT = "server/routes";

const ROUTE_PATTERN = /app\.get\(\s*["'`]([^"'`]+)["'`]/g;
const RETURNS_ARRAY = /res\.(?:json|send)\(\s*[a-zA-Z_$][\w$]*\s*\)/;
const DATABASE_LIMIT = /\.limit\s*\(|\bLIMIT\s+\$?\{?|\bOFFSET\s+\$?\{?/;
const BOUNDED_HELPER = /\b(?:sendBoundedList|sendLegacyListPage|sendStructuredListPage)\s*[<(]/;
const PAGINATION_CONTRACT = /\bpageSize\b|\btotalPages\b|\bhasNextPage\b|X-Total-Count/;
const SELECTS = /\.select\(\s*\)|\.select\(\s*\{[\s\S]*?\}\s*\)/;

function routeBlocks(source) {
  const blocks = [];
  for (const match of source.matchAll(ROUTE_PATTERN)) {
    const start = match.index ?? 0;
    const next = source.indexOf("\n  app.", start + 1);
    blocks.push({ route: match[1], block: source.slice(start, next === -1 ? source.length : next) });
  }
  return blocks;
}

/** Every GET handler in one source text, classified. */
export function classifyRouteSource(source) {
  return routeBlocks(source).map(({ route, block }) => {
    const bounded = DATABASE_LIMIT.test(block) || BOUNDED_HELPER.test(block);
    return {
      route,
      unboundedCandidate: RETURNS_ARRAY.test(block) && SELECTS.test(block) && !bounded,
      nativePagination: bounded && (PAGINATION_CONTRACT.test(block) || BOUNDED_HELPER.test(block)),
    };
  });
}

function listFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(projectRoot, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listFiles(relative));
    else if (/\.(ts|js|mjs)$/.test(entry.name) && !/\.test\./.test(entry.name)) files.push(relative);
  }
  return files;
}

/** { "route  file": count } of unbounded list handlers (a route paged natively elsewhere is excluded). */
export function measureUnboundedListEndpoints() {
  const handlers = [];
  for (const file of listFiles(ROUTES_ROOT).sort()) {
    const source = fs.readFileSync(path.join(projectRoot, file), "utf8");
    for (const handler of classifyRouteSource(source)) handlers.push({ ...handler, file });
  }
  const pagedRoutes = new Set(handlers.filter((h) => h.nativePagination).map((h) => h.route));
  const counts = {};
  for (const handler of handlers) {
    if (!handler.unboundedCandidate || pagedRoutes.has(handler.route)) continue;
    const key = `${handler.route}  ${handler.file}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Entries that are new or grew against the baseline. */
export function compareUnboundedListEndpoints(current, baseline) {
  return Object.entries(current)
    .filter(([key, count]) => count > (baseline[key] ?? 0))
    .map(([key, count]) => ({ endpoint: key, count, allowed: baseline[key] ?? 0 }));
}

function total(counts) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

function main() {
  const current = measureUnboundedListEndpoints();
  if (process.argv.includes("--list")) for (const key of Object.keys(current)) console.log(key);
  const section = readRatchet(SECTION);
  const regressions = compareUnboundedListEndpoints(current, section.endpoints);
  if (regressions.length > 0) {
    console.error("New unbounded list endpoints. Answer them through sendBoundedList (server/lib/sqlListPage.ts):");
    for (const { endpoint, count, allowed } of regressions) console.error(`- ${endpoint}: ${count} (allowed ${allowed})`);
    process.exitCode = 1;
    return;
  }
  if (process.argv.includes("--update")) {
    writeRatchet(SECTION, { ...section, total: total(current), endpoints: current });
    console.log(`Lowered the unbounded-list baseline to ${total(current)} handlers.`);
    return;
  }
  console.log(`Unbounded list endpoints: ${total(current)} (baseline ${section.total}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
