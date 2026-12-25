#!/usr/bin/env node
/**
 * claude-session-gate.mjs
 *
 * Claude Code hooks, wired in .claude/settings.json:
 *
 *   session-start  turns on the committed git hooks, so the push gate works
 *                  even in a fresh clone where npm ci has not run yet.
 *   before-edit    refuses the first edit of a repository file in each session
 *                  and shows CONTRIBUTING.md. The next attempt goes through.
 *   before-bash    refuses a git push that bypasses the push gate.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Remembers that one session (or one subagent in it) was shown the rules. */
function markerFor(input) {
  const key = createHash("sha256")
    .update(`${projectRoot}\n${input.session_id}\n${input.agent_id ?? ""}`)
    .digest("hex")
    .slice(0, 32);
  return path.join(os.tmpdir(), `erp-rules-read-${key}`);
}

function deny(reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    })
  );
}

export function bypassesPushGate(command) {
  // Text being written to a file or quoted in a message is not a command.
  const code = command
    .replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, "$3")
    .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '""');
  const push = code.match(/\bgit\b[^\n;&|]*\bpush\b[^\n;&|]*/g);
  if (!push) return false;
  return push.some((part) => /--no-verify\b/.test(part)) || /\bSKIP_TSC_CHECK=|\bcore\.hooksPath\b/i.test(code);
}

function sessionStart(input) {
  // A cleared or summarized conversation no longer holds the rules, so show them again.
  rmSync(markerFor(input), { force: true });
  execFileSync("git", ["config", "core.hooksPath", "scripts/git-hooks"], { cwd: projectRoot, stdio: "ignore" });
  console.log(
    "Before changing code in this repository, read CONTRIBUTING.md. Before pushing, commit and run " +
      "`npm run preflight` with a 10-minute timeout; git push refuses a commit that has not passed it."
  );
}

function beforeEdit(input) {
  const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
  if (!target) return;
  const relative = path.relative(projectRoot, path.resolve(input.cwd ?? projectRoot, target));
  if (relative.startsWith("..") || path.isAbsolute(relative)) return;
  const marker = markerFor(input);
  if (existsSync(marker)) return;
  const rules = readFileSync(path.join(projectRoot, "CONTRIBUTING.md"), "utf8");
  writeFileSync(marker, "");
  deny(
    "Nothing was changed. Every session must read the repository rules before its first edit. " +
      `They are below. Follow them, then make the same edit again.\n\n${rules}`
  );
}

function beforeBash(input) {
  if (!bypassesPushGate(input.tool_input?.command ?? "")) return;
  deny(
    "This push skips the repository's push gate. Run `npm run preflight`, fix what fails, then push normally. " +
      "If the gate itself is broken, tell the owner; only they may bypass it."
  );
}

const actions = { "session-start": sessionStart, "before-edit": beforeEdit, "before-bash": beforeBash };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  actions[process.argv[2]](JSON.parse(readFileSync(0, "utf8")));
}
