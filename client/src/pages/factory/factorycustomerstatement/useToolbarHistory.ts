// Extracted from ./useFactoryCustomerStatementState.ts
import { useMemo } from "react";

export function useToolbarHistory(
  statement: import("./statementHelpers").StatementData | undefined,
  filterDestination: string,
  filterDateFrom: string,
  filterDateTo: string
) {
  return useMemo(() => {
    if (!statement?.balanceHistory) return [];
    return statement.balanceHistory.filter((entry) => {
      if (filterDestination) {
        const dest = entry.destination?.toLowerCase() ?? "";
        if (!dest.includes(filterDestination.toLowerCase())) return false;
      }
      if (filterDateFrom && entry.transactionDate) {
        if (entry.transactionDate.toString().slice(0, 10) < filterDateFrom) return false;
      }
      if (filterDateTo && entry.transactionDate) {
        if (entry.transactionDate.toString().slice(0, 10) > filterDateTo) return false;
      }
      return true;
    });
  }, [statement?.balanceHistory, filterDestination, filterDateFrom, filterDateTo]);
}
