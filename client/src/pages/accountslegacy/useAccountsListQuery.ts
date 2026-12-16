// Extracted from ./useAccountsLegacyStatementModel.ts
import { useQuery } from "@tanstack/react-query";
import { getQueryFn } from "@/lib/queryClient";
import { Account } from "../accounts/accountTypes";
import { useAccountsLegacyStatementSharing } from "./useAccountsLegacyStatementSharing";

type AccountList = { accounts: Account[]; asOfDate: string };

type StatementModelState = ReturnType<typeof useAccountsLegacyStatementSharing>["d"];

/** Parent groups are only offered while editing a ledger (not a group) account. */
export function needsParentGroups(d: StatementModelState) {
  return (
    !!d.selectedCompany && d.editDialogOpen && !!d.alterSelectedAccount && d.alterSelectedAccount.subType !== "Group"
  );
}

/**
 * Accounts query — includes the selected period end date so the list balance
 * is always computed through the same cut-off as the opened statement.
 */
export function useAccountsListQuery(d: StatementModelState) {
  return useQuery<AccountList>({
    queryKey: [d.accountsListUrl, d.selectedCompany?.id, d.periodFilter.toDate || null, "book-balance", d.appMode],
    queryFn: (context) => {
      const params = new URLSearchParams();
      if (d.periodFilter.toDate) params.set("endDate", d.periodFilter.toDate);
      // The Accounts page and its statements must reconcile with posted voucher
      // USD amounts; current-rate FX values belong to the valuation report.
      if (d.appMode !== "factory") params.set("balanceBasis", "book");
      return getQueryFn<AccountList>({ on401: "throw" })({ ...context, queryKey: [`${d.accountsListUrl}?${params}`] });
    },
    enabled: !!d.selectedCompany && d.accountTabAccess.showViewAccounts,
  });
}
