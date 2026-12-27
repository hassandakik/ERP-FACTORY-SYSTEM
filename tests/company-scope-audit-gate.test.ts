/**
 * The company-scope audit (scripts/audit-company-scope.mjs) as a gate, run as a
 * process: on the repository it passes --fail-on-findings with no unreviewed
 * finding and no stale review, and the two reviewed Factory exceptions (the
 * globally unique container-number guard in the dispatch PO import receipt and
 * the vouchers catalog-trigger probe in the dispatch trip posting) are reported
 * as reviewed rather than suppressed; a server file with an unscoped query on a
 * high-risk table fails the gate.
 */
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const run = promisify(execFile);
const AUDIT = path.resolve("scripts/audit-company-scope.mjs");

async function audit(cwd: string, ...args: string[]) {
  try {
    const { stdout } = await run(process.execPath, [AUDIT, ...args], { cwd, env: process.env });
    return { code: 0, out: stdout };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string };
    return { code: failed.code ?? 1, out: failed.stdout ?? "" };
  }
}

describe("company-scope audit gate", () => {
  it("passes the repository and keeps the reviewed Factory exceptions visible", async () => {
    const result = await audit(process.cwd(), "--json", "--fail-on-findings");
    expect(result.code).toBe(0);
    const report = JSON.parse(result.out);
    expect(report).toMatchObject({ findingCount: 0, staleReviews: [] });
    expect(report.reviewedFiles).toEqual(
      expect.arrayContaining([
        "server/services/import/factoryDispatchPoImportReceipt.ts",
        "server/services/factory/assertHardenedFinancialSchemaTx.ts",
      ])
    );
  }, 60_000);

  it("fails on an unscoped query against a high-risk table", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "company-scope-gate-"));
    try {
      mkdirSync(path.join(root, "server"), { recursive: true });
      writeFileSync(
        path.join(root, "server", "leaky.ts"),
        "export const leaky = (db: any) => db.execute(`SELECT id FROM vouchers WHERE voucher_number = 'X'`);\n"
      );
      const result = await audit(root, "--fail-on-findings");
      expect(result.code).toBe(1);
      expect(result.out).toContain("server/leaky.ts");
      expect(result.out).toContain("direct-sql-high-risk-without-company-marker");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});
