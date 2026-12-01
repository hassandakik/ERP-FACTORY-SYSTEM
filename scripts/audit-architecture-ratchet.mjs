#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { census } from "./audit-architecture-census.mjs";
import { readSourceLinePolicy } from "./audit-file-lines.mjs";
import { git } from "./lib/architecture-history.mjs";
import { applyExceptions, compareArchitecture, validateExceptions } from "./lib/architecture-ratchet.mjs";
import { readRatchet } from "./lib/ratchets.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== "--compare-ref" || !/^[a-f0-9]{40}$/.test(args[1])) {
  throw new Error("Usage: node scripts/audit-architecture-ratchet.mjs --compare-ref <full commit SHA>");
}
const policy = readSourceLinePolicy();
const exceptionConfig = readRatchet("architecture-exceptions");
const { errors: exceptionErrors, exceptions } = validateExceptions(exceptionConfig);
if (exceptionErrors.length) throw new Error("Invalid architecture-exceptions section of config/ratchets.json:\n" + exceptionErrors.join("\n"));

// git's rename detection: moved and renamed modules keep their history.
// -l0 lifts diff.renameLimit; above it git silently stops detecting renames.
function renamesBetween(base) {
  const raw = git(root, ["diff", "--name-status", "-z", "-l0", "-M50%", base, "HEAD"]).split("\0");
  const renames = new Map();
  for (let i = 0; i < raw.length; ) {
    const status = raw[i++];
    if (!status) continue;
    if (status.startsWith("R") || status.startsWith("C")) {
      const from = raw[i++], to = raw[i++];
      if (status.startsWith("R")) renames.set(from, to);
    } else i++;
  }
  return renames;
}
const base = git(root, ["merge-base", "HEAD", args[1]]).trim();
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "architecture-base-"));
const checkout = path.join(directory, "checkout");
const destination = path.join(root, "artifacts/architecture-census/ratchet.json");
let added = false;
try {
  git(root, ["worktree", "add", "--detach", checkout, base]);
  added = true;
  fs.symlinkSync(path.join(root, "node_modules"), path.join(checkout, "node_modules"), "dir");
  const before = census(checkout, policy, { historyLimit: 0 });
  const after = census(root, policy, { historyLimit: 0 });
  for (const report of [before, after]) {
    if (report.dirty || report.skipped.length || report.summary.parseErrorFiles) {
      throw new Error("Incomplete architecture census at " + report.commit);
    }
  }
  const renames = renamesBetween(base);
  const { remaining: findings, unused } = applyExceptions(compareArchitecture(before, after, policy.reviewTargets, { renames }), exceptions);
  for (const entry of unused) console.warn("Unused architecture exception (remove it): " + entry.file + " " + entry.metric);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, JSON.stringify({ base, head: after.commit, renames: renames.size, exceptionsApplied: exceptions.length - unused.length, findings }, null, 2) + "\n");
  console.log("Architecture no-growth findings: " + findings.length);
  for (const finding of findings.slice(0, 100)) {
    console.error(JSON.stringify(finding));
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "\n## Architecture no-growth gate\n\nFindings: " + findings.length + "\n");
  }
  if (findings.length) process.exitCode = 1;
} finally {
  if (added) git(root, ["worktree", "remove", "--force", checkout]);
  fs.rmSync(directory, { recursive: true, force: true });
}
