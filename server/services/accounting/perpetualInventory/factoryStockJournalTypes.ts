// Extracted from ./factoryStockJournal.ts
export interface FactoryStockJournalResult {
  companyId: number;
  date: string;
  voucherId: number | null;
  /** Why nothing was posted, when nothing was. */
  skipped?: "not-active" | "supplier-partner" | "nothing-to-post" | "period-closed";
  /** The company's closed-books date, when the run was skipped as period-closed. */
  closedThrough?: string | null;
  accounts: Array<{ accountCode: string; target: string; ledgerBalance: string; amount: string }>;
  received: string;
  /** What is left for Production Variance, once the tagged changes have their own lines. */
  variance: string;
  /** The tagged value changes posted to their own accounts (debit positive), by account code. */
  explained: Record<string, string>;
  unvalued: number;
}
