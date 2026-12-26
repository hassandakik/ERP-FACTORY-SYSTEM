#!/usr/bin/env node
// Fast, mandatory source and release-note checks before the existing preflight.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifySourceFile, readSourceLinePolicy } from "./audit-file-lines.mjs";
import { inspectAgentChanges } from "./lib/agent-change-guard.mjs";
import { git } from "./lib/architecture-history.mjs";
import { validateExceptions } from "./lib/architecture-ratchet.mjs";
import { readRatchet } from "./lib/ratchets.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readChangedApplicationFiles(rootDir, base, head, policy) {
  const fields = git(rootDir, ["diff", "--name-status", "-z", "--no-ext-diff", "-M50%", "-l0", base, head]).split("\0");
  const changes = [];
  for (let i = 0; i < fields.length;) {
    const status = fields[i++];
    if (!status) continue;
    const first = fields[i++];
    const move = status.startsWith("R") || status.startsWith("C");
    const from = status === "A" || status.startsWith("C") ? null : first;
    const to = status === "D" ? null : move ? fields[i++] : first;
    const application = (file) => file && classifySourceFile(file, policy) === "application";
    if (!application(from) && !application(to)) continue;
    changes.push({
      from,
      to,
      before: application(from) ? git(rootDir, ["show", `${base}:${from}`]) : null,
      after: application(to) ? git(rootDir, ["show", `${head}:${to}`]) : null,
    });
  }
  return changes;
}

function main(args) {
  if (args.length && (args.length !== 2 || args[0] !== "--compare-ref" || !/^[0-9a-f]{40}$/.test(args[1]))) {
    throw new Error("Usage: npm run guard:agent -- [--compare-ref <full SHA>]");
  }
  if (!args.length) git(root, ["fetch", "--quiet", "origin", "main"]);
  const head = git(root, ["rev-parse", "HEAD"]).trim();
  const base = git(root, ["merge-base", head, args[1] ?? "origin/main"]).trim();
  if (head === base) return console.log("Agent guard: no branch commits to check.");
  if (git(root, ["status", "--porcelain", "--untracked-files=no"]).trim()) {
    throw new Error("Commit or stash tracked changes before checking the exact push commit.");
  }
  const policy = readSourceLinePolicy();
  const { errors, exceptions } = validateExceptions(readRatchet("architecture-exceptions"));
  if (errors.length) throw new Error(errors.join("\n"));
  const changes = readChangedApplicationFiles(root, base, head, policy);
  const findings = inspectAgentChanges(changes, policy, exceptions);
  if (findings.length) {
    for (const finding of findings) console.error(JSON.stringify(finding));
    throw new Error(`${findings.length} architecture finding(s): split cohesive responsibilities or remove new debt before pushing.`);
  }
  execFileSync(process.execPath, ["--test", "tests/ci-release-version.node.test.mjs"], {
    cwd: root, stdio: "inherit", env: { ...process.env, RELEASE_BASE_SHA: base },
  });
  console.log(`Agent guard: passed ${changes.length} changed application file(s), architecture debt and release-note checks at ${head.slice(0, 12)}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(`Agent guard: ${error.message}`); process.exitCode = 1; }
}
