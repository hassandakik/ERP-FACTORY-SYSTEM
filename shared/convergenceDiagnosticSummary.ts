/** Portable company-scoped reconciliation evidence, without amounts or record identities. */
export interface ConvergenceDiagnosticSummary {
  schemaVersion: 1;
  companyId: number;
  generatedAt: string;
  clean: boolean;
  accountingSnapshots: number;
  stockSnapshots: number;
  discrepancyCount: number;
  checks: {
    domain: "accounting" | "inventory";
    code: string;
    count: number;
  }[];
}
