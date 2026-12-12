/**
 * Path-based classifiers that ratchets key on, for the feature-folder move
 * codemod (audit item 4.3). A pure move must not change how any of them see a
 * file, otherwise a per-module baseline (i18n literals per module, raw fetch
 * in pages/components, route-file rules) moves between buckets.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./moduleGraph.mjs";
import { resolveModule } from "../../i18n-audit-lib.mjs";

function i18nModuleRules() {
  const ratchets = JSON.parse(fs.readFileSync(path.join(ROOT, "config/ratchets.json"), "utf8"));
  return ratchets.ratchets?.["i18n-audit-policy"]?.moduleRules ?? [];
}

/** Top-level areas that audits scope by prefix (pages/components for UI and raw-fetch rules, routes for route rules). */
const SCOPES = [
  "client/src/pages/",
  "client/src/components/",
  "client/src/lib/",
  "client/src/hooks/",
  "server/routes/",
  "server/services/",
  "server/storage/",
  "server/edge/",
  "server/lib/",
];

function scopeOf(file) {
  return SCOPES.find((prefix) => file.startsWith(prefix)) ?? path.posix.dirname(file).split("/").slice(0, 2).join("/");
}

/** Returns (from, to) => reason string when the move changes a classification, else null. */
export function createClassifier() {
  const rules = i18nModuleRules();
  return (from, to) => {
    const before = resolveModule(from, rules);
    const after = resolveModule(to, rules);
    if (before !== after) return `i18n module ${before} -> ${after}`;
    if (scopeOf(from) !== scopeOf(to)) return `audit scope ${scopeOf(from)} -> ${scopeOf(to)}`;
    return null;
  };
}

/** Moves whose i18n module or audit scope would change: [{ from, to, reason }]. */
export function classificationChanges(moves) {
  const classify = createClassifier();
  const changes = [];
  for (const [from, to] of Object.entries(moves)) {
    const reason = classify(from, to);
    if (reason) changes.push({ from, to, reason });
  }
  return changes;
}
