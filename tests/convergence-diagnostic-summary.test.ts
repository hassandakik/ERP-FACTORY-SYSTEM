import { describe, expect, it } from "vitest";
import { buildConvergenceDiagnosticSummary } from "../server/services/accounting/convergence/convergenceDiagnosticSummary";

describe("compact convergence diagnostic evidence", () => {
  it("counts each domain and code without disclosing amounts or record identities", () => {
    const result = {
      companyId: 7,
      clean: false,
      accountingSnapshots: 8,
      stockSnapshots: 5,
      discrepancies: [
        { domain: "accounting" as const, identity: "PRIVATE", code: "MISMATCH", expected: "SECRET", actual: "SECRET" },
        { domain: "inventory" as const, identity: "PRIVATE", code: "MISMATCH", expected: "SECRET", actual: "SECRET" },
        { domain: "accounting" as const, identity: "PRIVATE", code: "MISMATCH", expected: "SECRET", actual: "SECRET" },
      ],
    };
    const summary = buildConvergenceDiagnosticSummary(result, "2026-11-28T00:00:00.000Z");
    expect(summary).toEqual({
      schemaVersion: 1,
      companyId: 7,
      generatedAt: "2026-11-28T00:00:00.000Z",
      clean: false,
      accountingSnapshots: 8,
      stockSnapshots: 5,
      discrepancyCount: 3,
      checks: [
        { domain: "accounting", code: "MISMATCH", count: 2 },
        { domain: "inventory", code: "MISMATCH", count: 1 },
      ],
    });
    expect(JSON.stringify(summary)).not.toMatch(/PRIVATE|SECRET|identity|expected|actual/);
    expect(buildConvergenceDiagnosticSummary({ ...result, clean: true }).clean).toBe(false);
    expect(result.discrepancies).toHaveLength(3);
  });
});
