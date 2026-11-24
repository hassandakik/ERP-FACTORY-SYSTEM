import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repository = fileURLToPath(new URL("../", import.meta.url));
const verifier = path.join(repository, "scripts/verify-pr-protection-policy.mjs");

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), "ci-protection-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of [
    "config/pr-protection-policy.json",
    ".github/workflows/pr-checks.yml",
    ".github/workflows/security.yml",
    ".github/workflows/repo-maintenance.yml",
    ".github/workflows/main-certification.yml",
  ]) {
    const destination = path.join(root, file);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, readFileSync(path.join(repository, file)));
  }
  const run = () => spawnSync(process.execPath, [verifier], { cwd: root, encoding: "utf8" });
  const change = (file, edit) => {
    const target = path.join(root, file);
    writeFileSync(target, edit(readFileSync(target, "utf8")));
  };
  return { run, change };
}

test("the checked-in policy protects all ten live contexts", (t) => {
  const f = fixture(t);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  const policy = JSON.parse(result.stdout);
  assert.equal(policy.requiredContexts.length, 10);
  assert.ok(policy.requiredContexts.includes("Dependency Review"));
  assert.ok(!policy.retiredCompatibilityContexts.includes("Dependency Review"));
});

for (const filter of ["paths", "paths-ignore"]) {
  test(`a required producer cannot disappear behind a ${filter} workflow filter`, (t) => {
    const f = fixture(t);
    f.change(".github/workflows/pr-checks.yml", (source) =>
      source.replace("  pull_request:\n", `  pull_request:\n    ${filter}: [docs/**]\n`)
    );
    const result = f.run();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /path.filter/i);
  });
}

test("removing a required producer or its PR trigger is rejected", (t) => {
  for (const remove of ["name: Dependency Review", "  pull_request:"]) {
    const f = fixture(t);
    f.change(".github/workflows/security.yml", (source) => source.replace(remove, "# removed"));
    assert.notEqual(f.run().status, 0);
  }
});

test("post-merge certification cannot become a PR-required workflow", (t) => {
  const f = fixture(t);
  f.change(".github/workflows/main-certification.yml", (source) => source.replace("on:\n", "on:\n  pull_request:\n"));
  assert.notEqual(f.run().status, 0);
});

for (const declaration of [
  "  pull_request:\n      paths: [docs/**]\n      branches: [main]\n",
  '  pull_request:\n    "paths": [docs/**]\n    branches: [main]\n',
  '  "pull_request": { paths: [docs/**], branches: [main] }\n',
]) {
  test(`YAML syntax cannot disguise a restricted producer: ${JSON.stringify(declaration)}`, (t) => {
    const f = fixture(t);
    f.change(".github/workflows/pr-checks.yml", (source) =>
      source.replace(/  pull_request:\n    branches:\n      - main\n/, declaration)
    );
    assert.notEqual(f.run().status, 0);
  });
}

test("a prefix match cannot stand in for the exact required check name", (t) => {
  const f = fixture(t);
  f.change(".github/workflows/pr-checks.yml", (source) =>
    source.replace("name: Classified untranslated-text audit", "name: Classified untranslated-text audit v2")
  );
  assert.notEqual(f.run().status, 0);
});

test("a required producer cannot exclude main or synchronization events", (t) => {
  for (const setting of [
    "branches: [release]",
    "branches: [main, '!main']",
    "branches-ignore: [main]",
    "types: [opened]",
  ]) {
    const f = fixture(t);
    f.change(".github/workflows/pr-checks.yml", (source) =>
      source.replace(/    branches:\n      - main\n/, `    ${setting}\n`)
    );
    assert.notEqual(f.run().status, 0);
  }
});
