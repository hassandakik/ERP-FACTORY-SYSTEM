/**
 * Data layer for the Agent Ledger page: every query and mutation the page
 * used to own inline. Query keys, selectors, URLs, and cache-invalidation
 * behaviour are identical to the original implementation in pages/Agents.tsx.
 */
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { transactionsIncludingCustomerMemo } from "./agentStatementMath";
import type { Account, Transaction } from "./agentStatementMath";
import { API } from "@/lib/api/endpoints";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";

/** The toast callable shape used by the mutation callbacks. */
type ToastFn = (props: { title?: string; description?: string; variant?: "default" | "destructive" }) => void;

export interface AgentAccount {
  id: number;
  companyId: number;
  accountId: string;
  accountType: string;
  accountName: string;
}

export function useAgentLedger(
  selectedCompany: { id?: number | null } | undefined | null,
  selectedAccount: Account | null,
  periodFilter: PeriodFilterValue,
  setSelectedAccount: (account: Account | null) => void,
  toast: ToastFn
) {
  // Factory routes resolve their own pinned company; shared ERP routes follow
  // currentCompanyId, which may differ when another browser tab switches ERP.
  const isFactory = useAppMode() === "factory";
  // Agent Ledger is a posted-transaction statement. Use book USD rather than
  // the current-rate FX display, which cannot reconcile with journal rows.
  const accountsUrl = isFactory ? "/api/factory/agents/accounts" : API.accounts.all.path;
  const accountsQueryUrl = isFactory ? accountsUrl : `${accountsUrl}?balanceBasis=book`;
  const pinnedUrl = isFactory ? "/api/factory/agents/pinned" : "/api/agent-accounts";
  const statementPrefix = isFactory ? "/api/factory/agents" : "/api/accounts";

  // Preserve the server envelope in the shared cache and normalize only for
  // this screen. That keeps navigation safe for pages that share this query key.
  const {
    data: allAccounts = [],
    isLoading: accountsLoading,
    isError: accountsError,
    isFetching: accountsFetching,
    refetch: retryAccounts,
  } = useQuery<AccountsAllPayload<Account>, Error, Account[]>({
    // Keep the base path as the cache-key prefix so voucher mutations still
    // invalidate the ledger, but never reuse a translated-accounts cache entry.
    queryKey: [accountsUrl, selectedCompany?.id, "book-balance"],
    queryFn: async () => {
      const response = await fetch(accountsQueryUrl, { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch agent ledger accounts");
      return response.json();
    },
    select: selectAccountsArray,
    enabled: !!selectedCompany,
    staleTime: 30_000,
  });

  const {
    data: agentAccountRows = [],
    isLoading: agentsLoading,
    isError: agentsError,
    isFetching: agentsFetching,
    refetch: retryAgents,
  } = useQuery<AgentAccount[]>({
    queryKey: [pinnedUrl, selectedCompany?.id],
    enabled: !!selectedCompany,
    staleTime: 30_000,
  });

  const accountTypeUrl = selectedAccount
    ? selectedAccount.type === "fixedAsset"
      ? "fixed-asset"
      : (selectedAccount.type || "").toLowerCase().replace(/[\s_]+/g, "-")
    : null;
  const transactionsQuery = useQuery<Transaction[]>({
    queryKey: selectedAccount
      ? [
          `${statementPrefix}/${accountTypeUrl}/${selectedAccount.accountId}/transactions`,
          { companyId: selectedCompany?.id, startDate: periodFilter.fromDate, endDate: periodFilter.toDate },
        ]
      : [],
    queryFn: async ({ signal }) => {
      if (!selectedAccount) return [];
      const snapshot = captureCompanyReadSnapshot();
      const params = new URLSearchParams();
      if (periodFilter.fromDate) params.append("startDate", periodFilter.fromDate);
      if (periodFilter.toDate) params.append("endDate", periodFilter.toDate);
      const url = `${statementPrefix}/${accountTypeUrl}/${selectedAccount.accountId}/transactions${params.toString() ? `?${params.toString()}` : ""}`;
      const res = await fetch(url, { credentials: "include", signal });
      if (!res.ok) throw new Error("Failed to fetch transactions");
      const data: unknown = await res.json();
      assertCompanyReadSnapshot(snapshot);
      if (res.headers.get("X-Has-More") === "true" || (data && typeof data === "object" && "hasMore" in data && data.hasMore === true))
        throw new Error("Statement is incomplete. Narrow the date range before viewing or exporting balances.");
      if (!Array.isArray(data) && !(data && typeof data === "object" && "transactions" in data && Array.isArray(data.transactions)))
        throw new Error("Complete agent statement is unavailable.");
      return transactionsIncludingCustomerMemo(data);
    },
    enabled: !!selectedAccount && !!selectedCompany?.id,
  });

  const openingBalanceQuery = useQuery<{ balance: number; notInLedgerBefore?: string }>({
    queryKey:
      selectedAccount && periodFilter.fromDate
        ? [
            `${statementPrefix}/${accountTypeUrl}/${selectedAccount.accountId}/pre-period-balance`,
            { companyId: selectedCompany?.id, endDate: periodFilter.fromDate },
          ]
        : [],
    queryFn: async ({ signal }) => {
      if (!selectedAccount || !periodFilter.fromDate) throw new Error("An account and start date are required");
      const snapshot = captureCompanyReadSnapshot();
      const res = await fetch(
        `${statementPrefix}/${accountTypeUrl}/${selectedAccount.accountId}/pre-period-balance?endDate=${encodeURIComponent(periodFilter.fromDate)}`,
        { credentials: "include", signal }
      );
      if (!res.ok) throw new Error("Failed to fetch the opening balance");
      const data = await res.json();
      assertCompanyReadSnapshot(snapshot);
      return data;
    },
    enabled: !!selectedAccount && !!selectedCompany?.id && !!periodFilter.fromDate,
  });

  const addMutation = useMutation({
    mutationFn: async (account: Account) => {
      const res = await fetch(pinnedUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ accountId: account.id, accountType: account.type, accountName: account.name }),
      });
      if (!res.ok) throw new Error("Failed to add agent");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [pinnedUrl] });
      toast({ title: "Account added to Agent Ledger" });
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const removeMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const res = await fetch(`${pinnedUrl}/${encodeURIComponent(accountId)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to remove agent");
      return res.json();
    },
    onSuccess: (_, accountId) => {
      queryClient.invalidateQueries({ queryKey: [pinnedUrl] });
      if (selectedAccount?.id === accountId) setSelectedAccount(null);
      toast({ title: "Account removed from Agent Ledger" });
    },
    onError: (e: Error) => toast({ title: "Remove failed", description: e.message, variant: "destructive" }),
  });

  return {
    allAccounts,
    accountsLoading,
    agentAccountRows,
    agentsLoading,
    accountsError,
    agentsError,
    isRetryingAgentList: (accountsError && accountsFetching) || (agentsError && agentsFetching),
    retryAccounts,
    retryAgents,
    transactionsQuery,
    openingBalanceQuery,
    addMutation,
    removeMutation,
  };
}
