#!/usr/bin/env node
/**
 * audit-inline-role-checks.mjs
 *
 * Audit 3.9: access decisions are named permissions, not role-name string
 * comparisons scattered through handlers and components. Role semantics live
 * in shared/accessControlV2RolePermissions.ts (hasRolePermission) next to the
 * V2 evaluator. This ratchet counts, per file in server/ and client/src, the
 * inline comparisons of a role value with a role-name literal:
 *
 *   role === "Admin"      req.session.role !== "POS"      "Developer" === user.role
 *   role.toLowerCase() === "owner"
 *
 * A file may not gain one, and a file not in the baseline may have none. The
 * baseline is the inline-role-check-ratchet section of config/ratchets.json and
 * may only fall: after converting checks to hasRolePermission, run with
 * --update to lower it (it refuses to raise any count).
 *
 * Not counted: role-name arrays passed to requireRole/.includes (declarative
 * lists the route manifest already reviews) and the permission modules
 * themselves.
 *
 * Usage:
 *   node scripts/audit-inline-role-checks.mjs            # check
 *   node scripts/audit-inline-role-checks.mjs --update   # lower the baseline to the current counts
 *   node scripts/audit-inline-role-checks.mjs --list     # print current counts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "inline-role-check-ratchet";
const ROOTS = ["server", "client/src"];
/** Where role semantics are allowed to be spelled out. */
export const PERMISSION_MODULES = ["shared/accessControlV2RolePermissions.ts"];

const ROLE_NAMES = "Admin|Developer|Owner|Manager|POS|Normal User|View Only|Create Only|ERP Tester";
const ROLE_SUBJECT = String.raw`[\w$.?\]]*role(?:\(\))?(?:\.toLowerCase\(\)|\.trim\(\)|\s*\?\?\s*["'][^"']*["'])*`;
const SUBJECT_FIRST = new RegExp(
  String.raw`(?<![\w$])${ROLE_SUBJECT}\)?\s*[!=]==?\s*(["'\`])(?:${ROLE_NAMES})\1`,
  "gi"
);
const LITERAL_FIRST = new RegExp(String.raw`(["'\`])(?:${ROLE_NAMES})\1\s*[!=]==?\s*[\w$.?]*role\b`, "gi");

/** Number of inline role-name comparisons in one source text (comments ignored). */
export function countInlineRoleChecks(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  return (code.match(SUBJECT_FIRST)?.length ?? 0) + (code.match(LITERAL_FIRST)?.length ?? 0);
}

function listSourceFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(projectRoot, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listSourceFiles(relative));
    else if (/\.(ts|tsx|mts|mjs)$/.test(entry.name) && !/\.test\.(ts|tsx|mjs)$/.test(entry.name)) {
      files.push(relative);
    }
  }
  return files;
}

/** { file: count } for every server/client file with at least one inline role comparison. */
export function measureInlineRoleChecks() {
  const counts = {};
  for (const root of ROOTS) {
    for (const file of listSourceFiles(root).sort()) {
      if (PERMISSION_MODULES.includes(file)) continue;
      const count = countInlineRoleChecks(fs.readFileSync(path.join(projectRoot, file), "utf8"));
      if (count > 0) counts[file] = count;
    }
  }
  return counts;
}

/** Files whose count rose above the baseline (a file missing from the baseline has a baseline of 0). */
export function compareInlineRoleChecks(current, baseline) {
  const regressions = [];
  for (const [file, count] of Object.entries(current)) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) regressions.push({ file, count, allowed });
  }
  return regressions;
}

/** { server, client } totals. */
export function summarizeInlineRoleChecks(counts) {
  const summary = { server: 0, client: 0 };
  for (const [file, count] of Object.entries(counts)) summary[file.startsWith("server/") ? "server" : "client"] += count;
  return summary;
}

function main() {
  const current = measureInlineRoleChecks();
  if (process.argv.includes("--list")) {
    for (const [file, count] of Object.entries(current).sort(([, a], [, b]) => b - a)) console.log(`${count}\t${file}`);
  }
  const section = readRatchet(SECTION);
  const regressions = compareInlineRoleChecks(current, section.files);
  const summary = summarizeInlineRoleChecks(current);
  if (regressions.length > 0) {
    console.error(
      "Inline role comparisons increased. Use hasRolePermission from shared/accessControlV2RolePermissions.ts:"
    );
    for (const { file, count, allowed } of regressions) console.error(`- ${file}: ${count} (allowed ${allowed})`);
    process.exitCode = 1;
    return;
  }
  if (process.argv.includes("--update")) {
    writeRatchet(SECTION, { ...section, ...summary, files: current });
    console.log(`Lowered the inline-role-check baseline to server ${summary.server}, client ${summary.client}.`);
    return;
  }
  console.log(
    `Inline role checks: server ${summary.server}, client ${summary.client} ` +
      `(baseline server ${section.server}, client ${section.client}).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
