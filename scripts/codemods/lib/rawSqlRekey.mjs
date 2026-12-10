/**
 * Raw SQL approvals (docs/security/raw-sql-allowlist.json) are bound to a
 * scanner fingerprint that hashes the file path (scripts/lib/raw-sql-scanner.mjs
 * fingerprint()). A pure move leaves every reviewed site unchanged, so each
 * approval in a moved file is re-keyed to the fingerprint the same site has at
 * its new path. Entries keep their position; nothing else in them changes
 * (their path fields are rewritten with the other path keys).
 */
import fs from "node:fs";
import path from "node:path";
import { scanSource } from "../../lib/raw-sql-scanner.mjs";
import { ROOT } from "./moduleGraph.mjs";

const ALLOWLIST = "docs/security/raw-sql-allowlist.json";
const SCANNED = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|sql)$/;

/**
 * Old fingerprint -> new fingerprint for every site in the moved files. Reads
 * each file at its new location (after the move); import specifier edits do
 * not touch SQL sites, so the sites line up one to one.
 */
export function rawSqlIdChanges(moves) {
  const changes = new Map();
  for (const [from, to] of Object.entries(moves)) {
    if (!SCANNED.test(to) || to.endsWith(".d.ts")) continue;
    const source = fs.readFileSync(path.join(ROOT, to), "utf8");
    const before = scanSource(from, source);
    const after = scanSource(to, source);
    if (before.length !== after.length) throw new Error(`raw SQL sites differ by path in ${to}`);
    before.forEach((site, i) => {
      if (site.id !== after[i].id) changes.set(site.id, after[i].id);
    });
  }
  return changes;
}

/** Applies rawSqlIdChanges to the allowlist; returns the number of entries re-keyed. */
export function rekeyRawSqlAllowlist(moves) {
  const changes = rawSqlIdChanges(moves);
  const file = path.join(ROOT, ALLOWLIST);
  const allowlist = JSON.parse(fs.readFileSync(file, "utf8"));
  let count = 0;
  for (const entry of allowlist.entries) {
    const next = changes.get(entry.id);
    if (!next) continue;
    entry.id = next;
    count++;
  }
  if (count) fs.writeFileSync(file, JSON.stringify(allowlist, null, 2) + "\n");
  return count;
}

export const RAW_SQL_ALLOWLIST = ALLOWLIST;
