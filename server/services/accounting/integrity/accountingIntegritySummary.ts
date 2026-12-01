import type { AccountingIntegritySummary } from "@shared/accountingIntegritySummary";
import type { AccountingIntegrityReport } from "./accountingIntegrityDiagnostic";

/** Whitelist the existing read-only check results; omit samples and financial amounts. */
export function buildAccountingIntegritySummary(report: AccountingIntegrityReport): AccountingIntegritySummary {
  const counts = { pass: 0, warn: 0, fail: 0 };
  const checks = report.checks.map(({ key, status, count }) => {
    counts[status]++;
    return { key, status, count };
  });
  return {
    schemaVersion: 1,
    companyId: report.companyId,
    generatedAt: report.generatedAt,
    status: report.status,
    trialBalanceBalanced: report.trialBalance.balanced,
    counts,
    checks,
  };
}
