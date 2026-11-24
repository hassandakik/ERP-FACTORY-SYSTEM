import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("../scripts/check-changed-file-formatting.mjs", import.meta.url));

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "ci-format-selection-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      "git",
      ["-c", "core.hooksPath=/dev/null", "-c", "user.name=CI Fixture", "-c", "user.email=ci@example.invalid", ...args],
      {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
  const write = (file, source) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), source);
  };
  const commit = () => {
    git("add", ".");
    git("commit", "-qm", "fixture");
    return git("rev-parse", "HEAD").trim();
  };
  git("init", "-q", "--initial-branch=main");
  write("README.md", "baseline\n");
  write("scripts/source.mjs", "export const value = 1;\n");
  const base = commit();
  write(
    "node_modules/prettier/bin/prettier.cjs",
    'require("node:fs").writeFileSync("selected.json", JSON.stringify(process.argv.slice(2)));'
  );
  const run = (ref = base) => spawnSync(process.execPath, [script, "--base", ref], { cwd: root, encoding: "utf8" });
  return { root, git, write, commit, run };
}

test("complete Git selection includes renamed source paths with spaces and newlines", (t) => {
  const f = fixture(t);
  const name = "scripts/renamed with\nnewline.mjs";
  f.git("mv", "scripts/source.mjs", name);
  f.commit();
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(path.join(f.root, "selected.json"), "utf8")), ["--check", name]);
});

test("an unavailable comparison base fails instead of reporting no changed files", (t) => {
  const f = fixture(t);
  assert.notEqual(f.run("missing-base").status, 0);
  assert.equal(existsSync(path.join(f.root, "selected.json")), false);
});

test("a complete docs-only diff succeeds without formatting unrelated files", (t) => {
  const f = fixture(t);
  f.write("README.md", "updated\n");
  f.commit();
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No changed source files/);
  assert.equal(existsSync(path.join(f.root, "selected.json")), false);
});
