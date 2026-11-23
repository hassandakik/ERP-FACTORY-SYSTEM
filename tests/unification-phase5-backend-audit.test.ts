import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

describe("Phase 5 backend census (read-only)", () => {
  it("finds duplicate route registrations and direct route writes without modifying sources", () => {
    const root = mkdtempSync(join(tmpdir(), "unification-phase5-"));
    try {
      mkdirSync(join(root, "routes"));
      mkdirSync(join(root, "edge"));
      writeFileSync(
        join(root, "routes", "alpha.ts"),
        'export function registerAlpha() { app.get("/api/demo", handler); db.insert(items); }\n'
      );
      writeFileSync(
        join(root, "routes", "beta.ts"),
        'export function registerBeta() { app.get("/api/demo", handler); tx.update(items); }\n'
      );
      writeFileSync(join(root, "edge", "gamma.ts"), 'export function registerBeta() { return 1; }\n');
      const output = execFileSync(process.execPath, [
        resolve("scripts/audit-unification-phase5-backend.mjs"),
        "--root",
        root,
      ], { encoding: "utf8" });
      const report = JSON.parse(output);
      expect(report.counts.sourceFiles).toBe(3);
      expect(report.duplicateRoutes).toEqual([
        { route: "GET /api/demo", paths: ["routes/alpha.ts", "routes/beta.ts"] },
      ]);
      expect(report.duplicateExportNames).toContainEqual({
        name: "registerBeta",
        paths: ["edge/gamma.ts", "routes/beta.ts"],
      });
      expect(report.counts.routeAndEdgeDirectWrites).toBe(2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
