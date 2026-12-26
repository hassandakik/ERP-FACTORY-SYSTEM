/** Period totals of a statement: the server's figures for the whole period, else the sum of the rows shown. */
import { useMemo } from "react";
import type { AccountStatementPageMetadata, AccountStatementViewProps } from "./AccountStatementViewTypes";

export function useAccountStatementTotals(
  vouchersWithBalance: AccountStatementViewProps["vouchersWithBalance"],
  statementMetadata: AccountStatementPageMetadata | undefined
) {
  const totalDebit = useMemo(
    () =>
      Number.isFinite(statementMetadata?.periodDebitTotal)
        ? Number(statementMetadata?.periodDebitTotal)
        : vouchersWithBalance.reduce((s, v) => s + (v.totalDebit || 0), 0),
    [statementMetadata?.periodDebitTotal, vouchersWithBalance]
  );
  const totalCredit = useMemo(
    () =>
      Number.isFinite(statementMetadata?.periodCreditTotal)
        ? Number(statementMetadata?.periodCreditTotal)
        : vouchersWithBalance.reduce((s, v) => s + (v.totalCredit || 0), 0),
    [statementMetadata?.periodCreditTotal, vouchersWithBalance]
  );
  const transactionCount = Number.isFinite(statementMetadata?.total)
    ? Number(statementMetadata?.total)
    : vouchersWithBalance.length;

  return { transactionCount, totalDebit, totalCredit };
}
