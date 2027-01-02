import { useMemo } from "react";
import {
  groupTransactions,
  computeOpeningBalance,
  computeRunningBalances,
  computeClosingBalance,
  computePeriodTotals,
  type Account,
} from "./agentStatementMath";
import { buildStatementError } from "./buildStatementError";
import type { useAgentLedger } from "./useAgentLedger";

type LedgerQueries = ReturnType<typeof useAgentLedger>;

/** The chosen account's statement. It needs both the transactions and the opening balance, so either one failing is an error. */
export function useAgentStatement(
  selectedAccount: Account | null,
  transactionsQuery: LedgerQueries["transactionsQuery"],
  openingBalanceQuery: LedgerQueries["openingBalanceQuery"]
) {
  const openingBalanceRequired = true;
  const statement = useMemo(() => {
    if (
      !selectedAccount ||
      transactionsQuery.isError ||
      !transactionsQuery.data ||
      (openingBalanceRequired && (openingBalanceQuery.isError || !openingBalanceQuery.data))
    ) {
      return undefined;
    }
    const openingBalance = computeOpeningBalance(selectedAccount, openingBalanceRequired, openingBalanceQuery.data);
    const vouchersWithBalance = computeRunningBalances(
      groupTransactions(transactionsQuery.data),
      openingBalance,
      selectedAccount.type
    );
    return {
      vouchersWithBalance,
      openingBalance,
      closingBalance: computeClosingBalance(vouchersWithBalance, openingBalance),
      ...computePeriodTotals(vouchersWithBalance),
    };
  }, [
    openingBalanceQuery.data,
    openingBalanceQuery.isError,
    openingBalanceRequired,
    selectedAccount,
    transactionsQuery.data,
    transactionsQuery.isError,
  ]);

  const openingBalanceFailed = openingBalanceRequired && openingBalanceQuery.isError;
  const statementError = buildStatementError(transactionsQuery, openingBalanceFailed);
  const retryStatement = () => {
    if (transactionsQuery.isError) void transactionsQuery.refetch();
    else if (openingBalanceFailed) void openingBalanceQuery.refetch();
  };

  return {
    statement,
    statementError,
    retryStatement,
    statementLoading: transactionsQuery.isLoading || (openingBalanceRequired && openingBalanceQuery.isLoading),
    retryingStatement: transactionsQuery.isFetching || (openingBalanceRequired && openingBalanceQuery.isFetching),
  };
}
