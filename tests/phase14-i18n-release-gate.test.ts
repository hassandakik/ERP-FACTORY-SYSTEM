/**
 * Phase 14 trilingual release gate, exercised: the three supported languages
 * with Arabic as the only RTL language, the reviewed per-module baseline that
 * the untranslated-text audit enforces, the base-relative PR ratchet that fails
 * any increase, the classifier contract the PR job verifies, and the PR Checks
 * job that runs them. Interface-attribute translation and business-identifier
 * protection are exercised in tests/ui/application-interface-translator-runtime.test.ts,
 * skip navigation in every shell in tests/ui/app-shell-skip-navigation.test.tsx.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";

import { readRatchet } from "../scripts/lib/ratchets.mjs";
import { enforceBaseline } from "../scripts/i18n-audit-lib.mjs";
import {
  APPLICATION_LANGUAGES,
  isRtlApplicationLanguage,
  parseApplicationLanguage,
} from "../shared/applicationLanguageContract";

type Baseline = {
  schemaVersion: number;
  detectorVersion: number;
  policyDigest: string;
  maxActionable: number;
  maxUnclassified: number;
  modules: Record<string, { maxActionable: number }>;
};

function node(script: string, args: string[]) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
}

function reportWithin(baseline: Baseline) {
  return {
    detectorVersion: baseline.detectorVersion,
    policyDigest: baseline.policyDigest,
    totals: { actionable: 0, unclassified: 0 },
    modules: Object.fromEntries(Object.keys(baseline.modules).map((name) => [name, { actionable: 0 }])),
  };
}

describe("Phase 14 trilingual release gate", () => {
  it("supports all three languages and Arabic-only RTL", () => {
    expect([...APPLICATION_LANGUAGES]).toEqual(["en", "ar", "fr"]);
    expect(APPLICATION_LANGUAGES.map(isRtlApplicationLanguage)).toEqual([false, true, false]);
    expect(parseApplicationLanguage("fr")).toBe("fr");
    expect(parseApplicationLanguage("de")).toBe("en");
    expect(parseApplicationLanguage(undefined)).toBe("en");
  });

  it("keeps a classified audit and reviewed per-module ratchet", () => {
    const policy = readRatchet("i18n-audit-policy");
    const baseline = readRatchet("i18n-phase14-baseline") as Baseline;
    expect(policy.ignoredPathRules.every((rule: { reason?: string }) => Boolean(rule.reason))).toBe(true);
    expect(baseline.schemaVersion).toBe(2);
    expect(baseline.detectorVersion).toBe(9);
    // Ceilings, not pins: a lower reviewed count is a stronger gate.
    expect(baseline.maxActionable).toBeLessThanOrEqual(2520);
    expect(baseline.maxUnclassified).toBe(0);
    expect(Object.keys(baseline.modules)).toHaveLength(14);
    expect(baseline.modules["shared-ui"].maxActionable).toBeLessThanOrEqual(68);
    expect(baseline.modules["supplier-partner"].maxActionable).toBeLessThanOrEqual(13);
    expect(baseline.modules["properties-rentals"].maxActionable).toBeLessThanOrEqual(87);
    expect(baseline.modules["reports-exports"].maxActionable).toBeLessThanOrEqual(40);
    expect(baseline.modules["backend-messages"].maxActionable).toBeLessThanOrEqual(82);

    // The audit fails any total, module, unclassified or policy drift past the baseline.
    expect(enforceBaseline(reportWithin(baseline), baseline)).toEqual([]);
    const grown = reportWithin(baseline);
    grown.totals = { actionable: baseline.maxActionable + 1, unclassified: 1 };
    grown.modules["shared-ui"] = { actionable: baseline.modules["shared-ui"].maxActionable + 1 };
    grown.modules["new-module"] = { actionable: 2 };
    grown.policyDigest = "changed";
    expect(enforceBaseline(grown, baseline)).toEqual([
      "Audit policy changed; regenerate and review the module baseline before merging.",
      `Actionable literals increased from ${baseline.maxActionable} to ${baseline.maxActionable + 1}.`,
      "Unclassified literals increased to 1.",
      `shared-ui actionable literals increased from ${baseline.modules["shared-ui"].maxActionable} to ${
        baseline.modules["shared-ui"].maxActionable + 1
      }.`,
      "New module new-module has 2 actionable literals without a reviewed baseline.",
    ]);
  });

  it("fails a pull request that adds untranslated literals against its base", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-pr-ratchet-"));
    try {
      const write = (name: string, report: unknown) => {
        const file = path.join(directory, name);
        fs.writeFileSync(file, JSON.stringify(report));
        return file;
      };
      const report = (total: number, sharedUi: number) => ({
        detectorVersion: 9,
        policyDigest: "digest",
        totals: { actionable: total, unclassified: 0 },
        modules: { "shared-ui": { actionable: sharedUi }, "reports-exports": { actionable: total - sharedUi } },
      });
      const base = write("base.json", report(10, 4));

      expect(node("scripts/verify-i18n-pr-ratchet.mjs", [base, write("same.json", report(10, 4))]).status).toBe(0);
      expect(node("scripts/verify-i18n-pr-ratchet.mjs", [base, write("fewer.json", report(8, 3))]).status).toBe(0);

      const grown = node("scripts/verify-i18n-pr-ratchet.mjs", [base, write("grown.json", report(11, 5))]);
      expect(grown.status).toBe(1);
      expect(
        grown.stderr
          .split("\n")
          .filter((line) => line.startsWith("- "))
          .map((line) => line.slice(2))
      ).toEqual([
        "Total actionable literals increased from 10 to 11.",
        "shared-ui actionable literals increased from 4 to 5.",
      ]);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it("verifies the audit classifier and runs the enforced ratchet in PR Checks", () => {
    const classifier = node("scripts/verify-i18n-audit-classifier.mjs", []);
    expect(classifier.status, classifier.stderr).toBe(0);

    const workflow = parse(fs.readFileSync(".github/workflows/pr-checks.yml", "utf8"));
    const steps: Array<{ run?: string; uses?: string }> = workflow.jobs["i18n-audit"].steps;
    const commands = steps.flatMap((step) =>
      (step.run ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
    );
    expect(commands).toEqual(
      expect.arrayContaining([
        "node scripts/verify-i18n-audit-classifier.mjs",
        'node scripts/run-i18n-pr-ratchet.mjs "$base_sha" artifacts/i18n-audit',
      ])
    );
    // The full historical baseline runs inside the base-relative ratchet, always enforced.
    expect(commands.filter((line) => line.startsWith("node scripts/audit-i18n-phase14.mjs"))).toEqual([]);
    expect(commands.filter((line) => line.includes("--no-enforce"))).toEqual([]);
    expect(steps.map((step) => step.uses ?? "")).toEqual(
      // Actions are pinned to a tag or, for supply-chain hardening, a full commit SHA.
      expect.arrayContaining([expect.stringMatching(/^actions\/upload-artifact@(?:v7|[0-9a-f]{40})$/)])
    );
  });
});
