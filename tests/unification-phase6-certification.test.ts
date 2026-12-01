import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";

const verifier = resolve("scripts/verify-unification-phase6.mjs");
const manifest = JSON.parse(readFileSync(resolve("scripts/unification-phase6-certification.json"), "utf8"));
const exactSha = "a".repeat(40);

describe("Phase 6 certification never treats source existence as runtime proof", () => {
  it("includes all seven cross-module certification domains", () => {
    expect(manifest.domains.map((d: { id: string }) => d.id)).toEqual([
      "tenant-access",
      "parties",
      "finance",
      "inventory",
      "factory-dispatch",
      "retail",
      "documents",
    ]);
    expect(manifest.policy.requiresExactHeadSha).toBe(true);
    expect(manifest.policy.requiresDisposableDatabase).toBe(true);
    expect(manifest.policy.prohibitProductionWrites).toBe(true);
  });

  it("returns a source-only result, never a release certification", () => {
    const output = JSON.parse(execFileSync(process.execPath, [verifier], { encoding: "utf8" }));
    expect(output.status).toBe("SOURCE_MATRIX_PASS_ONLY");
    expect(output.certified).toBe(false);
    expect(output.domainCount).toBe(7);
  });

  it("refuses to certify without exact-SHA evidence", () => {
    const output = spawnSync(process.execPath, [verifier, "--certify", "missing-evidence.json", "--sha", exactSha], {
      encoding: "utf8",
    });
    expect(output.status).toBe(1);
    expect(JSON.parse(output.stdout).certified).toBe(false);
  });

  it("rejects deliberately incomplete or mismatched evidence", () => {
    const dir = mkdtempSync(join(tmpdir(), "phase6-proof-"));
    try {
      const evidencePath = join(dir, "evidence.json");
      writeFileSync(
        evidencePath,
        JSON.stringify({
          headSha: "b".repeat(40),
          branch: manifest.policy.targetBranch,
          ci: { status: "passed", proofUrl: "https://example.com/ci" },
        })
      );
      const output = spawnSync(process.execPath, [verifier, "--certify", evidencePath, "--sha", exactSha], {
        encoding: "utf8",
      });
      expect(output.status).toBe(1);
      const result = JSON.parse(output.stdout);
      expect(result.failures).toContain("Evidence SHA or branch does not match requested certification target");
      expect(result.certified).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
