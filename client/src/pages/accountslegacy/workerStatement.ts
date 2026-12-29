import type { AccountStatementChunk } from "@/lib/accountStatementContinuousClient";
import type { Transaction } from "../accounts/accountTypes";

function workerRows(payload: unknown): Transaction[] {
  return (
    Array.isArray(payload)
      ? payload
      : payload && typeof payload === "object" && "transactions" in payload && Array.isArray(payload.transactions)
        ? payload.transactions
        : []
  ) as Transaction[];
}

export function workerStatement(
  payload: unknown,
  period: { fromDate?: string | null; toDate?: string | null }
): AccountStatementChunk<Transaction> {
  const workerTransactions = workerRows(payload);
  const preNetBalance =
    payload && !Array.isArray(payload) && typeof payload === "object" && "preNetBalance" in payload
      ? Number(payload.preNetBalance) || 0
      : 0;
  const periodDebitTotal = workerTransactions.reduce((sum, row) => sum + (Number.parseFloat(row.debitAmount) || 0), 0);
  const periodCreditTotal = workerTransactions.reduce(
    (sum, row) => sum + (Number.parseFloat(row.creditAmount) || 0),
    0
  );
  return {
    transactions: workerTransactions,
    preNetBalance,
    periodPreNetBalance: preNetBalance,
    periodDebitTotal,
    periodCreditTotal,
    closingNetBalance: preNetBalance + periodDebitTotal - periodCreditTotal,
    total: workerTransactions.length,
    limit: Math.max(workerTransactions.length, 1),
    asOfDate: period.toDate || "",
    startDate: period.fromDate || null,
    endDate: period.toDate || "",
    continuous: true,
    chunkOpeningNet: preNetBalance,
    hasMore: false,
    nextCursor: null,
  };
}
