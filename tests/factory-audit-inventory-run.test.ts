/**
 * The Factory cache/permission review inventory (scripts/audit-factory.mjs),
 * run as a process: it reports a static, source-only inventory that includes
 * unscoped access queries and possible fail-open access checks, exits non-zero
 * under --strict while such findings remain, and writes nothing to the
 * working tree.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const AUDIT = "scripts/audit-factory.mjs";
const SKIPPED = new Set([".git", "node_modules"]);

// CI's backend shards run from a source tarball without .git, so fall back to
// every file's path, size and modification time when git cannot answer.
function fileSnapshot(directory = "."): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED.has(entry.name)) return [];
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return fileSnapshot(path);
    const { size, mtimeMs } = statSync(path);
    return [`${path} ${size} ${mtimeMs}`];
  });
}
const inGitCheckout = spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { encoding: "utf8" }).status === 0;
const workingTree = () =>
  inGitCheckout ? execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }) : fileSnapshot().join("\n");

describe("Factory review inventory", () => {
  it("reports source-only findings, fails under --strict and writes nothing", () => {
    const before = workingTree();
    const plain = spawnSync(process.execPath, [AUDIT], { encoding: "utf8" });
    expect(plain.status).toBe(0);
    const summary = JSON.parse(plain.stdout.slice(0, plain.stdout.indexOf("\n}\n") + 2));
    expect(summary.auditType).toBe("STATIC_SOURCE_ONLY");
    // Every finding is one of the audit's kinds; unscoped access keys are all fixed (0).
    expect(Object.keys(summary.findingCounts)).toEqual(
      expect.arrayContaining(["unscoped-factory-query", "review-fail-open-access"])
    );
    for (const kind of Object.keys(summary.findingCounts)) {
      expect(["unscoped-factory-query", "unscoped-access-query", "review-fail-open-access"]).toContain(kind);
    }
    expect(summary.unscopedFactoryAccessKeys).toBe(summary.findingCounts["unscoped-access-query"] ?? 0);

    const strict = spawnSync(process.execPath, [AUDIT, "--strict"], { encoding: "utf8" });
    expect(strict.status).toBe(1);
    expect(workingTree()).toBe(before);
  }, 60_000);
});
