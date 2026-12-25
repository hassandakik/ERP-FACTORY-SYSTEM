#!/usr/bin/env node
/**
 * audit-unbounded-list-endpoints.mjs
 *
 * Lists the GET handlers under server/routes that return an array with no LIMIT
 * (system audit BP-05: "155 unbounded list endpoints"), with the same block
 * heuristic as scripts/audit-heavy-list-endpoints.mjs. A read counts two ways:
 * a bare identifier sent from a select() (res.json(rows)), and — on collection
 * paths only, so /:id detail handlers are excluded — a list expression (bare
 * identifier, property access such as res.json(result.rows), and/or a mapped
 * array res.json(rows.map(...))) read with select() or a raw db.execute(sql`...`).
 * The second arm was added after the first silently missed handlers that shaped
 * their rows inline or returned the raw result's .rows (e.g. customer-proformas,
 * bale-products/merge-stats). A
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
// A list expression sent straight back: a bare identifier, a property access
// (res.json(result.rows), the pg query-result shape), and/or a mapped array
// (res.json(rows.map(...)) / res.json(result.rows.map(...))). The original
// RETURNS_ARRAY only matched a bare identifier, so handlers that shaped rows
// inline or returned the raw result's .rows slipped through uncounted — see
// registerProformaListRoute.ts and productReadRoutes.ts (merge-stats).
const RETURNS_LIST_EXPR =
  /res\.(?:json|send)\(\s*[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*(?:\.map\([\s\S]*?\))?\s*\)/;
const DATABASE_LIMIT = /\.limit\s*\(|\bLIMIT\s+\$?\{?|\bOFFSET\s+\$?\{?/;
const BOUNDED_HELPER = /\b(?:sendBoundedList|sendLegacyListPage|sendStructuredListPage)\s*[<(]/;
// Sends every row on purpose (its screen adds them up), so it is counted.
const COMPLETE_LIST = /\bsendCompleteList\s*[<(]/;
const PAGINATION_CONTRACT = /\bpageSize\b|\btotalPages\b|\bhasNextPage\b|X-Total-Count/;
const SELECTS = /\.select\(\s*\)|\.select\(\s*\{[\s\S]*?\}\s*\)/;
// A raw list read, e.g. db.execute(sql`SELECT ... FROM ...`). Handlers that
// read rows this way instead of through the query builder were invisible to the
// SELECTS heuristic alone.
const RAW_EXECUTE_READ = /db\.execute\(\s*sql`/;
// Collection paths only. A route that ends in a parameter segment (/:id) reads
// one record, so the mapped-array arm below must not count detail handlers that
// happen to shape a single row; the original bare-identifier arm is unchanged.
const DETAIL_PATH = /\/:[\w]+\/?$/;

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
    // Original arm: a bare identifier read with select(). Preserved exactly.
    const bareIdentifierCandidate = RETURNS_ARRAY.test(block) && SELECTS.test(block) && !bounded;
    // Added arm: a list expression (bare identifier, property access, and/or
    // mapped array) read with select() or a raw db.execute, limited to
    // collection paths so single-record detail handlers are not miscounted.
    const mappedOrRawCandidate =
      RETURNS_LIST_EXPR.test(block) &&
      (SELECTS.test(block) || RAW_EXECUTE_READ.test(block)) &&
      !DETAIL_PATH.test(route) &&
      !bounded;
    return {
      route,
      unboundedCandidate: COMPLETE_LIST.test(block) || bareIdentifierCandidate || mappedOrRawCandidate,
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
