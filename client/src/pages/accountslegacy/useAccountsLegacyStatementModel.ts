// Extracted from ./useAccountsLegacyModel.ts: account list, filters and the continuous statement query.
import { defined } from "@shared/defined";
import { useMemo, useEffect } from "react";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { getQueryFn, queryClient } from "@/lib/queryClient";
import { fetchAccountStatementChunk, type AccountStatementChunk } from "@/lib/accountStatementContinuousClient";
import { completeAccountStatement } from "@/lib/completeAccountStatement";
import { Account, Transaction } from "../accounts/accountTypes";
import type { GroupOption } from "./useAccountsLegacyModel";
import { useAccountsLegacyStatementSharing } from "./useAccountsLegacyStatementSharing";

type AccountList = { accounts: Account[]; asOfDate: string };

type StatementModelState = ReturnType<typeof useAccountsLegacyStatementSharing>["d"];

/** Parent groups are only offered while editing a ledger (not a group) account. */
function needsParentGroups(d: StatementModelState) {
  return (
    !!d.selectedCompany && d.editDialogOpen && !!d.alterSelectedAccount && d.alterSelectedAccount.subType !== "Group"
  );
}

/**
 * Accounts query — includes the selected period end date so the list balance
 * is always computed through the same cut-off as the opened statement.
 */
function useAccountsListQuery(d: StatementModelState) {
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

export function useAccountsLegacyStatementModel() {
  const {
    d,
    onBankSubmit,
    handleDeleteBankAccount,
    filterCurrency,
    setFilterCurrency,
    currentUser,
    exportLang,
    setExportLang,
    waRuleDialogOpen,
    setWaRuleDialogOpen,
    waRuleDraft,
    setWaRuleDraft,
    waChatSearch,
    setWaChatSearch,
    selectedAccountIsLedger,
    waChatsLoading,
    waChatsError,
    refetchWaChats,
    waRule,
    filteredWaChats,
    openWaRuleDialog,
    saveWaRuleMutation,
    sendWaStatementMutation,
    printRef,
    handlePrint,
  } = useAccountsLegacyStatementSharing();

  const { accountTabAccess } = d;

  const {
    data: accountsResponse,
    isLoading: accountsLoading,
    isError: accountsError,
    error: accountsQueryError,
    isFetching: accountsFetching,
    refetch: refetchAccounts,
  } = useAccountsListQuery(d);
  // Show customer-linked balances exactly as Factory Parties does, including
  // held pre-finalization charges and legacy operational amounts. Keep the
  // server's GL book balance unchanged for other accounting consumers.
  const allAccounts: Account[] = useMemo(() => {
    if (!accountTabAccess.showViewAccounts) return [];
    const accounts = accountsResponse?.accounts ?? [];
    return accounts.map((account) => {
      if (account.partyBalance === undefined) return account;
      return {
        ...account,
        balance: Number(account.partyBalance),
        balanceSide: account.partyBalanceSide ?? account.balanceSide,
      };
    });
  }, [accountsResponse?.accounts, accountTabAccess.showViewAccounts]);

  // Auto-select account when navigated here from ledger monthly summary (or any deep-link with ?accountId=)
  const { urlAccountId, selectedAccount, urlAccountType, fromExternalNavRef, setSelectedAccount } = d;
  useEffect(() => {
    if (!urlAccountId || !allAccounts.length || selectedAccount) return;
    const numId = parseInt(urlAccountId, 10);
    const found = urlAccountType
      ? allAccounts.find((a) => a.accountId === numId && a.type === urlAccountType)
      : allAccounts.find((a) => a.accountId === numId);
    if (found) {
      fromExternalNavRef.current = true;
      setSelectedAccount(found);
    }
  }, [allAccounts, selectedAccount, urlAccountId, urlAccountType, fromExternalNavRef, setSelectedAccount]);

  // Dedicated query for Group accounts used by the Parent Group combobox.
  // Uses the server's parent-group-only endpoint so
  // groups created there always appear here without needing /api/accounts/all to refresh.
  // Groups = accounts marked with subType "Group" OR accounts that happen to have children
  // (backward-compat: groups created before subType tagging still show up)
  const { data: groupOptions = [] } = useQuery<GroupOption[]>({
    queryKey: ["/api/ledger-accounts/parent-groups", d.selectedCompany?.id],
    queryFn: (context) =>
      getQueryFn<GroupOption[]>({ on401: "throw" })({
        ...context,
        queryKey: [`/api/ledger-accounts/parent-groups?companyId=${defined(d.selectedCompany, "selected company").id}`],
      }),
    enabled: needsParentGroups(d),
  });

  // Memoized on its primitive parts so the key keeps one identity per statement
  // and can be an effect dependency directly.
  const statementKeyCompanyId = d.selectedCompany?.id;
  const statementKeyAccountType = d.selectedAccount?.type;
  const statementKeyAccountId = d.selectedAccount?.accountId;
  const statementKeyFromDate = d.periodFilter.fromDate || null;
  const statementKeyToDate = d.periodFilter.toDate || null;
  const statementKeyEnabled = Boolean(d.selectedAccount);
  const accountStatementBaseKey = useMemo(
    () =>
      statementKeyEnabled
        ? [
            "account-statement",
            statementKeyCompanyId,
            statementKeyAccountType,
            statementKeyAccountId,
            statementKeyFromDate,
            statementKeyToDate,
          ]
        : ["account-statement", "disabled"],
    [
      statementKeyEnabled,
      statementKeyCompanyId,
      statementKeyAccountType,
      statementKeyAccountId,
      statementKeyFromDate,
      statementKeyToDate,
    ]
  );

  const accountStatementUrl = useMemo(() => {
    if (!d.selectedAccount) return "";
    const params = new URLSearchParams();
    if (d.periodFilter.fromDate) params.append("startDate", d.periodFilter.fromDate);
    if (d.periodFilter.toDate) params.append("endDate", d.periodFilter.toDate);
    if (d.selectedAccount.type === "factoryWorker") {
      return `/api/factory/workers/${d.selectedAccount.accountId}/statement?${params.toString()}`;
    }
    const accountType = (d.selectedAccount.type || "").toLowerCase().replace(" ", "-");
    return `/api/accounts/${accountType}/${d.selectedAccount.accountId}/transactions?${params.toString()}`;
  }, [d.selectedAccount, d.periodFilter.fromDate, d.periodFilter.toDate]);

  const {
    data: statementPages,
    isLoading: transactionsLoading,
    isError: transactionsQueryIsError,
    error: transactionsQueryError,
    isFetching: transactionsFetching,
    refetch: refetchTransactions,
    hasNextPage: statementHasNextPage,
    isFetchingNextPage: statementFetchingNextPage,
    fetchNextPage: fetchNextStatementPage,
  } = useInfiniteQuery({
    queryKey: [...accountStatementBaseKey, "continuous-pages"],
    initialPageParam: null as string | null,
    queryFn: async (context): Promise<AccountStatementChunk<Transaction>> => {
      const { pageParam, signal } = context;
      if (!d.selectedAccount) throw new Error("Account selection is required");
      if (d.selectedAccount.type !== "factoryWorker") {
        return fetchAccountStatementChunk<Transaction>(accountStatementUrl, pageParam, signal);
      }

      const payload = await getQueryFn<unknown>({ on401: "throw" })({
        ...context,
        queryKey: [accountStatementUrl],
      });
      const workerTransactions = (
        Array.isArray(payload)
          ? payload
          : payload && typeof payload === "object" && "transactions" in payload && Array.isArray(payload.transactions)
            ? payload.transactions
            : []
      ) as Transaction[];
      const preNetBalance =
        payload && !Array.isArray(payload) && typeof payload === "object" && "preNetBalance" in payload
          ? Number(payload.preNetBalance) || 0
          : 0;
      const periodDebitTotal = workerTransactions.reduce(
        (sum, row) => sum + (Number.parseFloat(row.debitAmount) || 0),
        0
      );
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
        asOfDate: d.periodFilter.toDate || "",
        startDate: d.periodFilter.fromDate || null,
        endDate: d.periodFilter.toDate || "",
        continuous: true,
        chunkOpeningNet: preNetBalance,
        hasMore: false,
        nextCursor: null,
      };
    },
    getNextPageParam: (lastPage: AccountStatementChunk<Transaction>) =>
      lastPage.hasMore && lastPage.nextCursor ? lastPage.nextCursor : undefined,
    enabled: !!d.selectedAccount && accountTabAccess.showViewAccounts,
    staleTime: 30 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  useEffect(() => {
    if (!statementHasNextPage || statementFetchingNextPage || transactionsQueryIsError) return;
    void fetchNextStatementPage();
  }, [statementHasNextPage, statementFetchingNextPage, transactionsQueryIsError, fetchNextStatementPage]);

  const statementCompletion = useMemo(() => {
    const pages = statementPages?.pages ?? [];
    const first = pages[0];
    if (!first) return { data: undefined, error: null as Error | null };
    try {
      const completion = completeAccountStatement(pages);
      if (!completion.complete) return { data: undefined, error: null as Error | null };
      return { data: { ...first, transactions: completion.transactions }, error: null as Error | null };
    } catch (error) {
      return { data: undefined, error: error instanceof Error ? error : new Error("Invalid account statement") };
    }
  }, [statementPages?.pages]);
  const rawTransactionData = statementCompletion.data;

  useEffect(() => {
    if (!selectedAccount || !rawTransactionData) return;
    queryClient.setQueryData(accountStatementBaseKey, rawTransactionData);
  }, [selectedAccount, rawTransactionData, accountStatementBaseKey]);

  return {
    d,
    onBankSubmit,
    handleDeleteBankAccount,
    filterCurrency,
    setFilterCurrency,
    currentUser,
    exportLang,
    setExportLang,
    waRuleDialogOpen,
    setWaRuleDialogOpen,
    waRuleDraft,
    setWaRuleDraft,
    waChatSearch,
    setWaChatSearch,
    selectedAccountIsLedger,
    waChatsLoading,
    waChatsError,
    refetchWaChats,
    waRule,
    filteredWaChats,
    openWaRuleDialog,
    saveWaRuleMutation,
    sendWaStatementMutation,
    printRef,
    handlePrint,
    accountTabAccess,
    accountsLoading,
    accountsError,
    accountsQueryError,
    accountsFetching,
    refetchAccounts,
    allAccounts,
    groupOptions,
    transactionsLoading: transactionsLoading || (!transactionsQueryIsError && !!statementPages && !rawTransactionData),
    transactionsQueryError: transactionsQueryError ?? statementCompletion.error,
    transactionsFetching,
    refetchTransactions,
    rawTransactionData,
  };
}
