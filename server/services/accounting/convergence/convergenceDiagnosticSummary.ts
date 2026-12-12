import type { ConvergenceDiagnosticSummary } from "@shared/convergenceDiagnosticSummary";
import type { ConvergenceReconciliationResult } from "./convergenceReconciliationTypes";

export function buildConvergenceDiagnosticSummary(
  result: ConvergenceReconciliationResult,
  generatedAt = new Date().toISOString()
): ConvergenceDiagnosticSummary {
  const counts = new Map<string, ConvergenceDiagnosticSummary["checks"][number]>();
  for (const { domain, code } of result.discrepancies) {
    const key = JSON.stringify([domain, code]);
    const existing = counts.get(key);
    if (existing) existing.count++;
    else counts.set(key, { domain, code, count: 1 });
  }
  return {
    schemaVersion: 1,
    companyId: result.companyId,
    generatedAt,
    clean: result.clean && result.discrepancies.length === 0,
    accountingSnapshots: result.accountingSnapshots,
    stockSnapshots: result.stockSnapshots,
    discrepancyCount: result.discrepancies.length,
    checks: [...counts.values()].sort((a, b) => a.domain.localeCompare(b.domain) || a.code.localeCompare(b.code)),
  };
}
