import { describe, expect, it } from "vitest";
import { buildAccountingIntegritySummary } from "../server/services/accounting/integrity/accountingIntegritySummary";
import type { AccountingIntegrityReport } from "../server/services/accounting/integrity/accountingIntegrityDiagnostic";

describe("portable accounting integrity evidence", () => {
  it("preserves check outcomes and company identity but omits private source samples and amounts", () => {
    const report: AccountingIntegrityReport = {
      companyId: 7,
      generatedAt: "2026-11-27T10:00:00.000Z",
      status: "fail",
      checks: [
        { key: "balanced", status: "pass", count: 0, amount: null, explanation: "pass", samples: [] },
        {
          key: "unbalanced",
          status: "fail",
          count: 2,
          amount: "123456.78",
          explanation: "PRIVATE_EXPLANATION",
          samples: [{ customerName: "PRIVATE_CUSTOMER" }],
        },
        { key: "legacy", status: "warn", count: 3, amount: null, explanation: "legacy", samples: [] },
      ],
      trialBalance: {
        balanced: false,
        unexplainedDifference: "123456.78",
        differenceComponents: { account: "123456.78" },
      },
    };
    const summary = buildAccountingIntegritySummary(report);
    expect(summary).toMatchObject({
      schemaVersion: 1,
      companyId: 7,
      status: "fail",
      trialBalanceBalanced: false,
      counts: { pass: 1, warn: 1, fail: 1 },
      checks: [
        { key: "balanced", status: "pass", count: 0 },
        { key: "unbalanced", status: "fail", count: 2 },
        { key: "legacy", status: "warn", count: 3 },
      ],
    });
    expect(JSON.stringify(summary)).not.toMatch(/PRIVATE_|123456\.78|samples|explanation|differenceComponents/);
    expect(report.checks[1].samples).toHaveLength(1);
  });
});
