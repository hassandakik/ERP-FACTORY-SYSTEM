export type AccountingCheckStatus = "pass" | "warn" | "fail";

/** A portable summary of the existing company accounting integrity diagnostic. */
export interface AccountingIntegritySummary {
  schemaVersion: 1;
  companyId: number;
  generatedAt: string;
  status: AccountingCheckStatus;
  trialBalanceBalanced: boolean;
  counts: Record<AccountingCheckStatus, number>;
  checks: {
    key: string;
    status: AccountingCheckStatus;
    count: number;
  }[];
}
