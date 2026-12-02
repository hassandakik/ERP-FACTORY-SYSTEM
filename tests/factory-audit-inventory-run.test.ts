/**
 * The Factory cache/permission review inventory (scripts/audit-factory.mjs),
 * run as a process: it reports a static, source-only inventory that includes
 * unscoped access queries and possible fail-open access checks, exits non-zero
 * under --strict while such findings remain, and writes nothing to the
 * working tree.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const AUDIT = "scripts/audit-factory.mjs";
const workingTree = () => execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" });

describe("Factory review inventory", () => {
  it("reports source-only findings, fails under --strict and writes nothing", () => {
    const before = workingTree();
    const plain = spawnSync(process.execPath, [AUDIT], { encoding: "utf8" });
    expect(plain.status).toBe(0);
    const summary = JSON.parse(plain.stdout.slice(0, plain.stdout.indexOf("\n}\n") + 2));
    expect(summary.auditType).toBe("STATIC_SOURCE_ONLY");
    expect(Object.keys(summary.findingCounts)).toEqual(
      expect.arrayContaining(["unscoped-access-query", "review-fail-open-access"])
    );

    const strict = spawnSync(process.execPath, [AUDIT, "--strict"], { encoding: "utf8" });
    expect(strict.status).toBe(1);
    expect(workingTree()).toBe(before);
  }, 60_000);
});
