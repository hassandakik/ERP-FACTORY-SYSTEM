import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { readChangedApplicationFiles } from "../scripts/agent-guard.mjs";
import test from "node:test";
import { readSourceLinePolicy } from "../scripts/audit-file-lines.mjs";
import { inspectAgentChanges } from "../scripts/lib/agent-change-guard.mjs";
import { reviewMergedReleaseFiles } from "../scripts/lib/merged-release-audit.mjs";

const policy = readSourceLinePolicy();
const large = (lines) => Array.from({ length: lines }, (_, i) => `// line ${i}`).join("\n") + "\n";
const file = "server/services/example.ts";
const change = (before, after, from = file, to = file) => ({ before, after, from, to });
const inspect = (...changes) => inspectAgentChanges(changes, policy);
const sizeViolations = (result) => result.filter((finding) => finding.metric === "physical-lines");
const note = (filename, status = "added") => ({ filename, status });
const history = "client/src/lib/releaseHistory.json";

test("new application files must not exceed the 300-line review threshold", () => {
  assert.deepEqual(inspect(change(null, large(300))), []);
  assert.equal(sizeViolations(inspect(change(null, large(301))))[0].after, 301);
  assert.equal(sizeViolations(inspect(change(null, large(501))))[0].after, 501);
});

test("existing oversized source may shrink or remain the same, never grow", () => {
  assert.deepEqual(inspect(change(large(340), large(340))), []);
  assert.deepEqual(inspect(change(large(340), large(339))), []);
  assert.equal(sizeViolations(inspect(change(large(340), large(341))))[0].before, 340);
});

test("rename retains the original size budget, but a copy does not", () => {
  assert.deepEqual(inspect(change(large(350), large(350), file, "server/services/renamed.ts")), []);
  assert.equal(sizeViolations(inspect(change(null, large(350), null, "server/services/copied.ts"))).length, 1);
});

test("unrelated test, generated, and tooling files do not count as application god files", () => {
  assert.deepEqual(inspect(change(null, large(700), null, "tests/example.test.ts")), []);
  assert.deepEqual(inspect(change(null, large(700), null, "scripts/example.mjs")), []);
});

test("changed application functions cannot add complexity debt", () => {
  const simple = "export function f(x: number) { return x; }\n";
  const complex =
    "export function f(x: number) {\n" +
    Array.from({ length: 12 }, (_, i) => `if(x === ${i}) return ${i};\n`).join("") +
    "return x;\n}\n";
  assert.ok(inspect(change(simple, complex)).some((item) => item.metric === "cyclomatic:count"));
  assert.deepEqual(inspect(change(complex, complex)), []);
});

test("a changed application file with syntax errors is blocked", () => {
  assert.ok(inspect(change(null, "export function ( {")).some((item) => item.metric === "syntax"));
});

test("post-merge audit catches missing, multiple or rewritten notes", () => {
  const files = [{ filename: "client/src/App.tsx", status: "modified" }];
  assert.equal(reviewMergedReleaseFiles(files).ok, false);
  assert.equal(
    reviewMergedReleaseFiles([...files, note("release-notes/a.json"), note("release-notes/b.json")]).ok,
    false
  );
  assert.equal(reviewMergedReleaseFiles([...files, note("release-notes/a.json", "modified")]).ok, false);
  assert.equal(reviewMergedReleaseFiles([...files, note("release-notes/a.json"), note(history, "modified")]).ok, false);
  assert.deepEqual(reviewMergedReleaseFiles([...files, note("release-notes/a.json")]), {
    ok: true,
    kind: "note",
    note: "release-notes/a.json",
  });
});

test("a dedicated fold has a distinct outcome, not another release number", () => {
  const fold = [note(history, "modified"), note("release-notes/a.json", "removed")];
  assert.deepEqual(reviewMergedReleaseFiles(fold), { ok: true, kind: "fold" });
  assert.equal(reviewMergedReleaseFiles([...fold, note("server/index.ts", "modified")]).ok, false);
});

test("Git-object inventory follows renames and distinguishes added files", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "agent-guard-"));
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args], {
      cwd: directory,
      encoding: "utf8",
    }).trim();
  try {
    git("init", "-q");
    mkdirSync(path.join(directory, "server/services"), { recursive: true });
    writeFileSync(path.join(directory, file), large(340));
    git("add", ".");
    git("commit", "-qm", "base");
    const base = git("rev-parse", "HEAD");
    const renamed = "server/services/renamed.ts";
    renameSync(path.join(directory, file), path.join(directory, renamed));
    writeFileSync(path.join(directory, "server/services/new.ts"), large(301));
    git("add", ".");
    git("commit", "-qm", "candidate");
    const changes = readChangedApplicationFiles(directory, base, git("rev-parse", "HEAD"), policy);
    assert.ok(changes.some(({ from, to }) => from === file && to === renamed));
    assert.ok(changes.some(({ from, to }) => from === null && to === "server/services/new.ts"));
    assert.deepEqual(
      sizeViolations(inspect(...changes)).map(({ file }) => file),
      ["server/services/new.ts"]
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("the owner WIP override still executes the fast guard and propagates failure", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "agent-hook-"));
  const head = "a".repeat(40);
  try {
    writeFileSync(path.join(directory, "git"), `#!/bin/sh\nprintf '%s\\n' '${head}'\n`, { mode: 0o755 });
    writeFileSync(path.join(directory, "node"), "#!/bin/sh\nprintf '%s\\n' \"$1\"\nexit 37\n", { mode: 0o755 });
    const hook = fileURLToPath(new URL("../scripts/git-hooks/pre-push", import.meta.url));
    const run = (ref, override) =>
      spawnSync("bash", [hook], {
        input: `refs/heads/work ${head} ${ref} ${"0".repeat(40)}\n`,
        encoding: "utf8",
        env: { ...process.env, PATH: directory + path.delimiter + process.env.PATH, SKIP_TSC_CHECK: override },
      });
    const fast = run("refs/heads/work", "1");
    assert.equal(fast.status, 37);
    assert.match(fast.stderr, /scripts\/agent-guard\.mjs/);
    const main = run("refs/heads/main", "1");
    assert.equal(main.status, 1);
    assert.match(main.stderr, /cannot push main/);
    const standard = run("refs/heads/work", "0");
    assert.equal(standard.status, 1);
    assert.match(standard.stderr, /scripts\/preflight\.mjs/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("post-merge audit is independent of skipped PR workflows and has no write permissions", () => {
  const workflow = YAML.parse(
    readFileSync(new URL("../.github/workflows/repo-maintenance.yml", import.meta.url), "utf8")
  );
  const job = workflow.jobs["merged-release-note-audit"];
  assert.ok(workflow.on.schedule.some(({ cron }) => cron === "37 * * * *"));
  assert.ok(workflow.on.workflow_dispatch.inputs.only.options.includes("release-note-audit"));
  assert.deepEqual(job.permissions, { contents: "read", "pull-requests": "read" });
  assert.ok(job.steps.some((step) => step.run === "node scripts/merged-release-audit.mjs"));
});
