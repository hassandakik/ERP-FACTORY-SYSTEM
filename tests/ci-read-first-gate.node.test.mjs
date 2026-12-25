import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { bypassesPushGate } from "../scripts/claude-session-gate.mjs";
import { selectChecks } from "../scripts/preflight.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = "a".repeat(40);
const names = (files) => selectChecks(files, base).map((check) => check.name);

function hook(action, input, tmp) {
  const result = spawnSync(process.execPath, ["scripts/claude-session-gate.mjs", action], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp },
    input: JSON.stringify({ session_id: "session-a", cwd: root, ...input }),
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}

test("the first repository edit of each session and subagent is refused with the rules", () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "read-first-"));
  try {
    const edit = { tool_input: { file_path: path.join(root, "server/index.ts") } };
    const outside = { tool_input: { file_path: path.join(os.tmpdir(), "notes.md") } };
    assert.equal(hook("before-edit", outside, tmp), null);

    const first = hook("before-edit", edit, tmp);
    assert.equal(first.permissionDecision, "deny");
    assert.ok(first.permissionDecisionReason.includes(readFileSync(path.join(root, "CONTRIBUTING.md"), "utf8")));

    assert.equal(hook("before-edit", edit, tmp), null);
    assert.equal(hook("before-edit", { ...edit, agent_id: "sub" }, tmp).permissionDecision, "deny");
    assert.equal(hook("before-edit", { ...edit, session_id: "session-b" }, tmp).permissionDecision, "deny");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("only pushes that skip the gate are refused", () => {
  assert.ok(bypassesPushGate("git push --no-verify"));
  assert.ok(bypassesPushGate("SKIP_TSC_CHECK=1 git push -u origin x"));
  assert.ok(bypassesPushGate("git -c core.hooksPath=/dev/null push"));
  assert.ok(!bypassesPushGate("git push -u origin x"));
  assert.ok(!bypassesPushGate("grep -rn -- --no-verify docs"));
  assert.ok(!bypassesPushGate("cat > a.md <<'EOF'\ngit push --no-verify\nEOF\ngit status"));
  assert.ok(bypassesPushGate("cat > a.md <<'EOF'\nnotes\nEOF\ngit push --no-verify"));
  assert.ok(!bypassesPushGate('git commit -m "explain git push --no-verify"'));
});

test("Claude settings run every gate action", () => {
  const settings = readFileSync(path.join(root, ".claude/settings.json"), "utf8");
  for (const action of ["session-start", "before-edit", "before-bash"]) assert.ok(settings.includes(action));
});

test("preflight picks checks from the changed files", () => {
  const docs = names(["docs/README.md"]);
  assert.ok(docs.includes("ERP version entry") && docs.includes("Documentation index"));
  assert.ok(!docs.includes("Type-check") && !docs.includes("Lint changed files"));

  const page = names(["client/src/pages/Home.tsx"]);
  assert.ok(page.includes("Type-check") && page.includes("Test type-check") && page.includes("Lint changed files"));
  assert.ok(!page.includes("Route access coverage"));
  assert.ok(names(["server/routes.ts"]).includes("Route access coverage"));
});
