import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/verify-dependency-audit.mjs", import.meta.url));
const linuxFixture = { skip: process.platform === "win32" };

function runAudit(t, report, { includeDev = false, exit = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ci-audit-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const fakeNpm = join(dir, "npm");
  const argsLog = join(dir, "args");
  const output = join(dir, "audit.json");
  writeFileSync(
    fakeNpm,
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "$FAKE_NPM_ARGS"\nprintf "%s\\n" "$FAKE_NPM_JSON"\nexit "$FAKE_NPM_EXIT"\n',
    { mode: 0o755 }
  );
  const raw = JSON.stringify(report);
  const result = spawnSync(process.execPath, [script, ...(includeDev ? ["--include-dev"] : []), `--report=${output}`], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: dir + delimiter + process.env.PATH,
      FAKE_NPM_ARGS: argsLog,
      FAKE_NPM_JSON: raw,
      FAKE_NPM_EXIT: String(exit),
    },
  });
  assert.equal(result.error, undefined);
  assert.equal(readFileSync(output, "utf8"), raw + "\n");
  assert.equal(readFileSync(argsLog, "utf8"), includeDev ? "audit --json\n" : "audit --omit=dev --json\n");
  return result;
}

function inventory(vulnerabilities) {
  return {
    auditReportVersion: 2,
    vulnerabilities,
    metadata: { vulnerabilities: { total: Object.keys(vulnerabilities).length } },
  };
}

test("a clean production audit makes one npm request and preserves its exact evidence", linuxFixture, (t) => {
  const result = runAudit(t, inventory({}));
  assert.equal(result.status, 0, result.stderr);
});

test("a deep audit makes one request for all dependencies", linuxFixture, (t) => {
  const result = runAudit(t, inventory({}), { includeDev: true });
  assert.equal(result.status, 0, result.stderr);
});

test("a valid nonzero npm result still blocks unreviewed high findings", linuxFixture, (t) => {
  const result = runAudit(
    t,
    inventory({ example: { name: "example", severity: "high", via: [], fixAvailable: true } }),
    { exit: 1 }
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unreviewed high\/critical/);
});

test("moderate findings do not change the existing blocking policy", linuxFixture, (t) => {
  const result = runAudit(t, inventory({ example: { name: "example", severity: "moderate", via: [] } }), {
    exit: 1,
  });
  assert.equal(result.status, 0, result.stderr);
});

for (const report of [
  {},
  { error: { code: "E503", summary: "registry unavailable" } },
  { ...inventory({}), metadata: { vulnerabilities: { total: 1 } } },
  inventory({ example: { name: "example", severity: "unknown", via: [] } }),
]) {
  test(`malformed or error npm response fails closed: ${JSON.stringify(report)}`, linuxFixture, (t) => {
    const result = runAudit(t, report, { exit: 1 });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /complete, valid vulnerability inventory/);
  });
}
