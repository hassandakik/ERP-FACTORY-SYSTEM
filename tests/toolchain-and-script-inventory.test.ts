import { describe, expect, it } from "vitest";

import { auditToolchainCoherence } from "../scripts/audit-toolchain-coherence.mjs";
import { auditScriptInventory, ENVIRONMENT_DEPENDENT } from "../scripts/audit-script-inventory.mjs";

describe("toolchain coherence", () => {
  it("states one Node version everywhere", () => {
    const report = auditToolchainCoherence();

    // Seven sources used to disagree, and the README — the one a new
    // contributor reads first — was the one that was wrong. A fresh clone
    // followed literally produced an environment violating engines.node.
    expect(report.failures, report.failures.join("\n")).toEqual([]);
  });

  it("checks every source that states a Node version", () => {
    const report = auditToolchainCoherence();

    // Guards against the audit silently checking nothing: if the workflow
    // scan stopped matching, or CircleCI's image moved to a form the regex
    // misses, coherence would pass vacuously.
    expect(report.summary.sourcesChecked).toBeGreaterThanOrEqual(10);
  });
});

describe("script inventory", () => {
  it("keeps every wired gate passing", () => {
    const report = auditScriptInventory();

    // A script wired into CI that cannot pass is either broken or lying, and
    // either way CI is not checking what its name claims. There is no
    // known-failing exception list: a wired gate passes or the audit fails.
    expect(report.failures, report.failures.join("\n")).toEqual([]);
    // This test spawns every wired gate as a child process (each capped at
    // 120 s by the audit itself); together they take ~30 s on a quiet machine,
    // so the 30 s suite default made it flake on loaded CI shards.
  }, 300_000);

  it("has no orphaned verify/audit script", () => {
    const report = auditScriptInventory({ run: false });

    expect(
      report.scripts.filter((entry) => entry.bucket === "orphan").map((entry) => entry.script),
      "verify/audit scripts invoked or exposed by nothing"
    ).toEqual([]);
  });

  it("still classifies most scripts as wired or chained", () => {
    const report = auditScriptInventory({ run: false });

    // If the invoker scan broke, everything would look orphaned and the
    // orphan check would be the only thing failing — this says so directly.
    expect(report.summary.wired + report.summary.chained).toBeGreaterThan(report.summary.orphan);
  });

  it("gives every environment-dependent exemption a reason", () => {
    for (const [script, reason] of Object.entries(ENVIRONMENT_DEPENDENT)) {
      expect(String(reason).length, `${script} needs a stated reason`).toBeGreaterThan(20);
    }
  });
});
