/**
 * Data layer for the Agent Ledger page: every query and mutation the page
 * used to own inline. Query keys, selectors, URLs, and cache-invalidation
 * behaviour are identical to the original implementation in pages/Agents.tsx.
 */
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { transactionsIncludingCustomerMemo } from "./agentStatementMath";
import type { Account, Transaction } from "./agentStatementMath";
import { API } from "@/lib/api/endpoints";
import { readCompleteHistory } from "@/lib/readCompleteHistory";
import { agentsText as t, agentsText } from "@/i18n/catalog/agents";

/** The toast callable shape used by the mutation callbacks. */
type ToastFn = (props: { title?: string; description?: string; variant?: "default" | "destructive" }) => void;

export interface AgentAccount {
  id: number;
  companyId: number;
  accountId: string;
  accountType: string;
  accountName: string;
}

type StatementOpening = { balance: number; notInLedgerBefore?: string };
type CompleteStatement = { transactions: Transaction[]; opening: StatementOpening };
type StatementRow = { kind: "posted" | "memo"; row: Transaction; memoIndex: number | null };
type StatementMetadata = { opening: StatementOpening; postedCount: number; memoCount: number };

function statementAccountTypePath(selectedAccount: Account | null) {
  if (!selectedAccount) return null;
  return selectedAccount.type === "fixedAsset"
    ? "fixed-asset"
    : (selectedAccount.type || "").toLowerCase().replace(/[\s_]+/g, "-");
}

function statementRowKey(entry: StatementRow): string {
  if (entry.kind === "memo" && entry.memoIndex != null && Number.isSafeInteger(entry.memoIndex) && entry.memoIndex >= 0)
    return "memo:" + entry.memoIndex;
  if (entry.kind === "posted" && Number.isSafeInteger(Number(entry.row?.entryId)) && Number(entry.row.entryId) !== 0)
    return "posted:" + entry.row.entryId;
  throw new Error(agentsText("agents.invalidStatementRow"));
}

async function loadCompleteStatement(url: string, companyId: number, signal: AbortSignal): Promise<CompleteStatement> {
  const { items, metadata } = await readCompleteHistory<StatementRow, StatementMetadata>(
    url,
    companyId,
    statementRowKey,
    signal
  );
  const posted = items.filter((entry) => entry.kind === "posted").map((entry) => entry.row);
  const memo = items.filter((entry) => entry.kind === "memo").map((entry) => entry.row);
  if (
    !metadata ||
    !Number.isFinite(metadata.opening?.balance) ||
    metadata.postedCount !== posted.length ||
    metadata.memoCount !== memo.length
  )
    throw new Error(agentsText("agents.incompleteStatementTotals"));
  return {
    transactions: transactionsIncludingCustomerMemo({ transactions: posted, notInLedger: { rows: memo } }),
    opening: metadata.opening,
  };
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
      if (!response.ok) throw new Error(agentsText("agents.failedToFetchAgent"));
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

  const accountTypeUrl = statementAccountTypePath(selectedAccount);
  const completeStatement = useQuery<CompleteStatement>({
    queryKey: selectedAccount
      ? [
          `${statementPrefix}/${accountTypeUrl}/${selectedAccount.accountId}/transactions`,
          {
            companyId: selectedCompany?.id,
            startDate: periodFilter.fromDate,
            endDate: periodFilter.toDate,
            history: "complete",
          },
        ]
      : [],
    queryFn: async ({ signal }) => {
      if (!selectedAccount || !selectedCompany?.id) throw new Error(agentsText("agents.selectAnAccountAnd"));
      const params = new URLSearchParams();
      if (periodFilter.fromDate) params.set("startDate", periodFilter.fromDate);
      if (periodFilter.toDate) params.set("endDate", periodFilter.toDate);
      const url = `${statementPrefix}/${accountTypeUrl}/${selectedAccount.accountId}/transactions?${params}`;
      return loadCompleteStatement(url, selectedCompany.id, signal);
    },
    enabled: !!selectedAccount && !!selectedCompany?.id,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const transactionsQuery = {
    ...completeStatement,
    data: completeStatement.isError ? undefined : completeStatement.data?.transactions,
  };
  const openingBalanceQuery = {
    ...completeStatement,
    data: completeStatement.isError ? undefined : completeStatement.data?.opening,
  };

  const addMutation = useMutation({
    mutationFn: async (account: Account) => {
      const res = await fetch(pinnedUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ accountId: account.id, accountType: account.type, accountName: account.name }),
      });
      if (!res.ok) throw new Error(agentsText("agents.failedToAddAgent"));
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [pinnedUrl] });
      toast({ title: t("agents.accountAddedAgent") });
    },
    onError: saveErrorToast(toast, { title: t("agents.saveFailed") }),
  });

  const removeMutation = useMutation({
    mutationFn: async (accountId: string) => {
      const res = await fetch(`${pinnedUrl}/${encodeURIComponent(accountId)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error(agentsText("agents.failedToRemoveAgent"));
      return res.json();
    },
    onSuccess: (_, accountId) => {
      void queryClient.invalidateQueries({ queryKey: [pinnedUrl] });
      if (selectedAccount?.id === accountId) setSelectedAccount(null);
      toast({ title: t("agents.accountRemovedAgent") });
    },
    onError: saveErrorToast(toast, { title: t("agents.removeFailed") }),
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
