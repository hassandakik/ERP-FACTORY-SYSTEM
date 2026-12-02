/**
 * Phase 9 final verification and release contract, exercised: the release
 * i18n verifier fails a report over the reviewed caps and passes the current
 * tree; the manual-only release workflow runs every gate and its final step
 * fails the release when any gate did not succeed; the current-main
 * reconciliation verifier the workflow runs passes; and the multilingual
 * browser smoke is required to run signed in.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";

import { readRatchet } from "../scripts/lib/ratchets.mjs";

type Step = { name?: string; id?: string; run?: string; uses?: string; env?: Record<string, string> };

const workflow = parse(fs.readFileSync(".github/workflows/release.yml", "utf8"));
const job = workflow.jobs.verify;
const steps: Step[] = job.steps;
const step = (name: string) => {
  const found = steps.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`release workflow has no step named ${name}`);
  return found;
};

function node(script: string, env: Record<string, string> = {}, args: string[] = []) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
}

/** A step's shell commands, one per line, with backslash continuations joined. */
function commandLines(run = "") {
  return run
    .replace(/\\\n\s*/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** The "- " failure lines a verifier prints after its heading. */
function failureLines(stderr: string) {
  return stderr
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2));
}

describe("Phase 9 final verification and release contract", () => {
  it("enforces a reviewed current-main untranslated-text ratchet", () => {
    const approved = readRatchet("i18n-phase9-final-release");
    expect(approved.schemaVersion).toBe(2);
    expect(approved.detectorVersion).toBe(9);
    expect(approved.policy.unclassifiedMustEqual).toBe(0);
    // Upper bounds: lowering a cap as strings are translated keeps this green.
    expect(approved.policy.totalActionableMustNotExceed).toBeLessThanOrEqual(2520);
    expect(approved.policy.requireExactModuleSet).toBe(true);
    expect(approved.modules["backend-messages"].maxActionable).toBeLessThanOrEqual(82);
    expect(approved.modules["shared-ui"].maxActionable).toBeLessThanOrEqual(68);

    // The release workflow enforces the reviewed caps on the real repository (see
    // "Final untranslated-text release ratchet" below). Here the verifier itself is
    // exercised: a baseline matching the measured audit passes, a tighter one fails.
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "phase9-release-"));
    try {
      const reportFile = path.join(directory, "report.json");
      expect(node("scripts/audit-i18n.mjs", {}, ["--json-out", reportFile, "--no-enforce"]).status).toBe(0);
      const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
      const sharedUi: number = report.modules["shared-ui"].actionable;

      const matching = structuredClone(approved);
      matching.policy.totalActionableMustNotExceed = report.totals.actionable;
      matching.policy.unclassifiedMustEqual = report.totals.unclassified;
      matching.modules = Object.fromEntries(
        Object.entries(report.modules as Record<string, { actionable: number }>).map(([name, module]) => [
          name,
          { maxActionable: module.actionable },
        ])
      );
      const matchingFile = path.join(directory, "matching.json");
      fs.writeFileSync(matchingFile, JSON.stringify(matching));
      const passed = node("scripts/verify-final-i18n-baseline.mjs", {
        PHASE9_I18N_RELEASE_BASELINE: matchingFile,
        PHASE9_I18N_AUDIT_REPORT: reportFile,
      });
      expect(passed.status, passed.stderr).toBe(0);
      const measured = JSON.parse(passed.stdout.slice(passed.stdout.indexOf("{\n")));
      expect(measured.status).toBe("phase9-release-ratchet-passed");
      expect(measured.actionable).toBe(report.totals.actionable);

      const tightened = structuredClone(matching);
      tightened.policy.totalActionableMustNotExceed = measured.actionable - 1;
      tightened.policy.unclassifiedMustEqual = 1;
      tightened.modules["shared-ui"] = { maxActionable: -1, mustRemainZero: true };
      tightened.modules["retired-module"] = { maxActionable: 0 };
      const file = path.join(directory, "baseline.json");
      fs.writeFileSync(file, JSON.stringify(tightened));
      const refused = node("scripts/verify-final-i18n-baseline.mjs", {
        PHASE9_I18N_RELEASE_BASELINE: file,
        PHASE9_I18N_AUDIT_REPORT: reportFile,
      });
      expect(refused.status).toBe(1);
      const reportModules = Object.keys(report.modules).sort();
      expect(failureLines(refused.stderr)).toEqual([
        `Unclassified findings changed: expected 1, received ${measured.unclassified}.`,
        `Total actionable findings exceed the reviewed cap: ${measured.actionable} > ${measured.actionable - 1}.`,
        `Module set changed: expected ${[...reportModules, "retired-module"].sort().join(", ")}, received ${reportModules.join(", ")}.`,
        `Module shared-ui exceeds its reviewed cap: ${sharedUi} > -1.`,
        ...(sharedUi === 0 ? [] : [`Module shared-ui must remain at zero actionable findings; received ${sharedUi}.`]),
        "Module retired-module is missing from the audit report.",
      ]);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  }, 60_000);

  it("keeps the complete release matrix manual and current-main scoped", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    expect(job.services.postgres.image).toBe("postgres:18");

    for (const name of [
      "TypeScript",
      "Production build",
      "Lint",
      "Current-main multilingual reconciliation",
      "Prepare disposable PostgreSQL schema",
      "Prepare disposable authenticated browser fixture",
      "Application startup and multilingual browser smoke",
      "Sharded backend tests and coverage",
      "Backend coverage thresholds",
      "Full frontend tests",
      "Frontend coverage thresholds",
      "API smoke sweep",
      "Final untranslated-text release ratchet",
      "Focused security checks",
      "Critical production dependency audit",
      "Verified secret scan",
      "Final production readiness",
    ]) {
      expect(step(name).run ?? step(name).uses, name).toBeTruthy();
    }
    expect(commandLines(step("Current-main multilingual reconciliation").run)).toEqual([
      "node scripts/verify-multilingual-current-main.mjs",
      "node scripts/verify-current-main-reconciliation.mjs",
      "node scripts/verify-current-main-release.mjs",
    ]);
    expect(commandLines(step("Final untranslated-text release ratchet").run).at(-1)).toBe(
      "node scripts/verify-final-i18n-baseline.mjs"
    );
    expect(commandLines(step("Application startup and multilingual browser smoke").run).at(-1)).toBe(
      "node scripts/run-language-browser-smoke.mjs"
    );
    expect(commandLines(step("Prepare disposable authenticated browser fixture").run)).toEqual([
      "node scripts/prepare-browser-smoke-fixture.mjs",
    ]);

    // The verifiers the workflow runs pass on the current tree.
    const currentMain = node("scripts/verify-current-main-release.mjs");
    expect(currentMain.status, currentMain.stderr).toBe(0);
    expect(JSON.parse(currentMain.stdout)).toMatchObject({
      automaticTriggers: false,
      productionReleaseAttested: false,
    });
  }, 30_000);

  it("fails the release when any gate did not succeed", () => {
    const enforce = step("Record and enforce final release result");
    const env = enforce.env ?? {};
    const ids = new Set(steps.map((candidate) => candidate.id).filter(Boolean));
    // Every recorded outcome belongs to a real step of this job.
    for (const [name, value] of Object.entries(env)) {
      const id = /^\$\{\{ steps\.([a-z0-9_]+)\.outcome \}\}$/.exec(value)?.[1];
      expect(id && ids.has(id), `${name}: ${value}`).toBe(true);
    }
    for (const required of ["INSTALL", "RECONCILIATION", "BROWSER_FIXTURE", "BROWSER_SMOKE", "SECRET_SCAN"]) {
      expect(env).toHaveProperty(required);
    }

    const summaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "phase9-summary-"));
    const run = (outcomes: Record<string, string>) =>
      spawnSync("bash", ["-c", enforce.run ?? ""], {
        encoding: "utf8",
        env: {
          PATH: process.env.PATH ?? "",
          GITHUB_STEP_SUMMARY: path.join(summaryDirectory, "summary.md"),
          ...outcomes,
        },
      });
    const allSucceeded = Object.fromEntries(Object.keys(env).map((name) => [name, "success"]));
    expect(run(allSucceeded).status).toBe(0);
    for (const failed of ["SECRET_SCAN", "BROWSER_SMOKE", "RECONCILIATION"]) {
      for (const outcome of ["failure", "skipped", ""]) {
        expect(run({ ...allSucceeded, [failed]: outcome }).status, `${failed}=${outcome}`).not.toBe(0);
      }
    }
    fs.rmSync(summaryDirectory, { recursive: true, force: true });
  });

  it("Authenticated browser coverage is required for the multilingual smoke", () => {
    expect(job.env).toMatchObject({
      ERP_SMOKE_REQUIRE_AUTHENTICATED: "1",
      ERP_SMOKE_REQUIRE_EXACT_ROUTES: "1",
    });
    // Signed in with the reviewed secrets, or a per-run account the fixture step creates.
    expect(job.env.ERP_SMOKE_USERNAME).toBe(
      "${{ secrets.PHASE9_ERP_SMOKE_USERNAME || format('phase9_ci_{0}', github.run_id) }}"
    );
    expect(job.env.ERP_SMOKE_PASSWORD).toBe(
      "${{ secrets.PHASE9_ERP_SMOKE_PASSWORD || format('phase9-ci-{0}-{1}', github.run_id, github.run_attempt) }}"
    );
  });
});
