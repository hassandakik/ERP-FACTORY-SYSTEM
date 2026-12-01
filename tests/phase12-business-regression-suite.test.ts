/**
 * The Phase 12 business regression runner, executed rather than read: list mode
 * names the smoke and full suites, a missing suite fails before anything runs,
 * and the suites are handed to Vitest serially. Fixture runs use a copy of the
 * runner in a temporary directory with a stand-in Vitest that prints its argv.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const RUNNER = path.resolve(process.cwd(), "scripts/run-phase12-business-regression.mjs");
const SMOKE = ["tests/workflow.test.ts", "tests/factory-container-lifecycle.test.ts"];
const CRITICAL = [
  "tests/pos.test.ts",
  "tests/vouchers.test.ts",
  "tests/accounting.test.ts",
  "tests/reports.test.ts",
  "tests/company-context-enforcement.test.ts",
  "tests/factory-mix-batch-stable-cost.test.ts",
  "tests/factory-locked-rate-migration.test.ts",
];

const run = (args: string[], cwd = process.cwd()) =>
  spawnSync(process.execPath, [RUNNER, ...args], { cwd, encoding: "utf8" });

const fixtures: string[] = [];
function fixture(suites: string[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phase12-runner-"));
  fixtures.push(dir);
  for (const suite of suites) {
    fs.mkdirSync(path.dirname(path.join(dir, suite)), { recursive: true });
    fs.writeFileSync(path.join(dir, suite), "");
  }
  const vitest = path.join(dir, "node_modules/vitest/vitest.mjs");
  fs.mkdirSync(path.dirname(vitest), { recursive: true });
  fs.writeFileSync(vitest, `console.log("VITEST_ARGV " + JSON.stringify(process.argv.slice(2)));\n`);
  return dir;
}
afterEach(() => {
  for (const dir of fixtures.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("Phase 12 business regression runner", () => {
  it("lists the two cross-module smoke workflows and the critical business domains", () => {
    const smoke = run(["--list", "--smoke"]);
    expect(smoke.status).toBe(0);
    expect(JSON.parse(smoke.stdout)).toEqual({ mode: "smoke", suites: SMOKE });

    const full = run(["--list"]);
    expect(full.status).toBe(0);
    expect(JSON.parse(full.stdout)).toEqual({ mode: "full", suites: [...SMOKE, ...CRITICAL] });
  });

  it("refuses to run when a required suite has disappeared", () => {
    const dir = fixture(SMOKE.slice(0, 1));
    const result = run(["--smoke"], dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Phase 12 business regression suite is incomplete/);
    expect(result.stderr).toMatch(/Missing: tests\/factory-container-lifecycle\.test\.ts/);
    expect(result.stdout).not.toMatch(/VITEST_ARGV/);
  });

  it("runs the selected suites through Vitest one file at a time", () => {
    const dir = fixture(SMOKE);
    const result = run(["--smoke"], dir);
    expect(result.status, result.stderr).toBe(0);
    const line = result.stdout.split("\n").find((entry) => entry.startsWith("VITEST_ARGV "));
    const argv = JSON.parse(line?.slice("VITEST_ARGV ".length) ?? "null");
    expect(argv).toEqual(["run", ...SMOKE, "--maxWorkers=1", "--no-file-parallelism"]);
  });
});
