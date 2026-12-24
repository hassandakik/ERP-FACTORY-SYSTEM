/** Replies shaped like the global-ledger and agent-statement routes (complete-history pages). */
import type { Account, Transaction } from "@/pages/agents/agentStatementMath";

export const account = (accountId: number, name: string, fields: Partial<Account> = {}): Account => ({
  id: `ledger:${accountId}`,
  accountId,
  type: "ledger",
  code: `L${accountId}`,
  name,
  balance: 150,
  balanceSide: "Dr",
  openingBalance: 0,
  openingBalanceSide: "Dr",
  active: true,
  ...fields,
});

export const entry = (entryId: number, fields: Partial<Transaction> = {}): Transaction => ({
  entryId,
  voucherId: entryId,
  debitAmount: "0",
  creditAmount: "0",
  narration: "",
  voucherNumber: `PV-${entryId}`,
  voucherType: "Payment",
  voucherDate: "2026-03-02",
  voucherDescription: "",
  ...fields,
});

/** One complete statement page: every posted row, then any amount kept outside the ledger. */
export const statementPage = (companyId: number, rows: Transaction[], opening = 100, fields = {}) => ({
  companyId,
  snapshotToken: "snap",
  offset: 0,
  total: rows.length,
  items: rows.map((row) => ({ kind: "posted", row, memoIndex: null })),
  nextOffset: null,
  metadata: { opening: { balance: opening }, postedCount: rows.length, memoCount: 0 },
  ...fields,
});
