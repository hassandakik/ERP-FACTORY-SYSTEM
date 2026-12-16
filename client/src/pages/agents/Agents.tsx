import { searchAny } from "@shared/searchNormalization";
/**
 * Agent Ledger page.
 *
 * Composes the agent list panel, the statement panel, and the add-account
 * dialog; data access lives in pages/agents/useAgentLedger.ts, statement
 * math in pages/agents/agentStatementMath.ts, and Excel export in
 * pages/agents/agentStatementExcel.ts.
 */
import { useState, useCallback, useMemo, Suspense, lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { BookOpen } from "lucide-react";
import { PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
import { useDateJump } from "@/hooks/use-date-jump";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import {
  groupTransactions,
  computeOpeningBalance,
  computeRunningBalances,
  computeClosingBalance,
  computePeriodTotals,
  withPartyDisplayBalance,
  type Account,
} from "./agentStatementMath";
import { useAgentLedger } from "./useAgentLedger";
import { AgentListPanel } from "./AgentListPanel";
import { voidAsync } from "@/lib/voidAsync";
const AgentStatementPanel = lazy(() =>
  import("./AgentStatementPanel").then((m) => ({ default: m.AgentStatementPanel }))
);
const AddAgentDialog = lazy(() => import("./AddAgentDialog").then((m) => ({ default: m.AddAgentDialog })));

export default function Agents() {
  const { selectedCompany } = useCompany();
  const factoryMode = useAppMode() === "factory";
  const { formatAmount, selectedCurrency, exchangeRate, isMultiCurrency, baseCurrency, displayCurrency } =
    useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();

  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("today"));
  useDateJump((date) => setPeriodFilter({ fromDate: date, toDate: date, preset: "custom" }));
  const [agentSearch, setAgentSearch] = useState("");
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addSearch, setAddSearch] = useState("");

  useEscapeBack(selectedAccount ? () => setSelectedAccount(null) : null, { priority: "layer" });
  const isPhone = useErpPhoneLayout();

  const {
    allAccounts,
    accountsLoading,
    agentAccountRows,
    agentsLoading,
    accountsError,
    agentsError,
    isRetryingAgentList,
    retryAccounts,
    retryAgents,
    transactionsQuery,
    openingBalanceQuery,
    addMutation,
    removeMutation,
  } = useAgentLedger(selectedCompany, selectedAccount, periodFilter, setSelectedAccount, toast);

  // Native FX-agent wallet is an independent denomination view; never
  // reinterpret historical USD journal columns as native EUR.
  const { data: fxWalletData } = useQuery<{
    wallets: Array<{
      wallet: { ledgerAccountId: number };
      state: { usd: string; eur: string; eurBookUsd: string };
      currentUsd: string | null;
      synchronized: boolean;
    }>;
  }>({
    queryKey: ["/api/factory/fx-agent-wallets", selectedCompany?.id, "agent-ledger"],
    queryFn: async () => {
      const response = await fetch("/api/factory/fx-agent-wallets", { credentials: "include" });
      if (!response.ok) throw new Error("Cannot load native FX agent balance");
      return response.json();
    },
    enabled: factoryMode && !!selectedAccount && !!selectedCompany,
    staleTime: 30_000,
  });
  const selectedFxWallet = fxWalletData?.wallets?.find(
    (item) => item.wallet.ledgerAccountId === Number(selectedAccount?.accountId)
  );

  const agentIds = useMemo(() => new Set(agentAccountRows.map((a) => a.accountId)), [agentAccountRows]);

  // Keep historical GL amounts on the server. Only these customer-linked
  // display cards use the same operational balance as Factory Parties.
  const displayAccounts = useMemo(() => allAccounts.map(withPartyDisplayBalance), [allAccounts]);

  const agentAccounts = useMemo(() => {
    return displayAccounts.filter((a) => agentIds.has(a.id) && searchAny(agentSearch, a.name, a.code));
  }, [displayAccounts, agentIds, agentSearch]);

  const availableAccounts = useMemo(() => {
    return displayAccounts.filter((a) => !agentIds.has(a.id) && searchAny(addSearch, a.name, a.code, a.type));
  }, [displayAccounts, agentIds, addSearch]);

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

  const handlePeriodChange = useCallback((v: PeriodFilterValue) => setPeriodFilter(v), []);

  const handleExportExcel = async () => {
    if (!selectedAccount || !statement || statementError || statement.vouchersWithBalance.length === 0) {
      toast({ title: "No data to export", variant: "destructive" });
      return;
    }
    // Load the spreadsheet implementation only when the user exports; it is not needed to open the ledger.
    const { exportProjectedAgentStatement } = await import("./agentStatementExcel");
    await exportProjectedAgentStatement(
      {
        account: selectedAccount,
        vouchersWithBalance: statement.vouchersWithBalance,
        openingBalance: statement.openingBalance,
        wallet: selectedFxWallet,
      },
      { selectedCurrency, baseCurrency, displayCurrency, exchangeRate, isMultiCurrency }
    );
    toast({ title: "Exported successfully" });
  };

  const handleAddAgent = (account: Account) => {
    addMutation.mutate(account);
  };

  const listPanel = (
    <div
      className={
        isPhone ? "flex w-full min-w-0 flex-col gap-2" : "flex w-80 shrink-0 min-w-0 flex-col gap-2 max-md:w-full"
      }
      data-testid="agent-list-column"
    >
      <AgentListPanel
        key={selectedCompany?.id ?? "loading"}
        loadError={
          (accountsError || agentsError) && (
            <ErrorState
              title="Unable to load some agent accounts"
              description={agentAccounts.length > 0 ? "Showing the last loaded agents." : undefined}
              actionLabel="Retry"
              onAction={() => {
                if (accountsError) void retryAccounts();
                if (agentsError) void retryAgents();
              }}
              actionPending={isRetryingAgentList}
            />
          )
        }
        agentAccounts={agentAccounts}
        hasAnyAgents={agentIds.size > 0}
        loading={agentsLoading || accountsLoading}
        search={agentSearch}
        onSearchChange={setAgentSearch}
        selectedAccountId={selectedAccount?.id ?? null}
        onSelect={setSelectedAccount}
        onRemove={async (accountId) => {
          await removeMutation.mutateAsync(accountId);
        }}
        formatAmount={formatAmount}
        onOpenAddDialog={() => {
          setAddSearch("");
          setAddDialogOpen(true);
        }}
        phone={isPhone}
      />
    </div>
  );
  const statementPanel = selectedAccount ? (
    <Suspense fallback={<LoadingState title="Opening agent statement…" />}>
      <AgentStatementPanel
        companyName={selectedCompany?.name}
        selectedAccount={selectedAccount}
        fxWallet={selectedFxWallet}
        periodFilter={periodFilter}
        onPeriodChange={handlePeriodChange}
        statement={statement}
        statementLoading={transactionsQuery.isLoading || (openingBalanceRequired && openingBalanceQuery.isLoading)}
        statementError={statementError}
        retryStatement={retryStatement}
        retryingStatement={transactionsQuery.isFetching || (openingBalanceRequired && openingBalanceQuery.isFetching)}
        onExportExcel={voidAsync(handleExportExcel)}
        onClearAccount={() => setSelectedAccount(null)}
        formatAmount={formatAmount}
        formatDisplayDate={formatDisplayDate}
        phone={isPhone}
      />
    </Suspense>
  ) : null;
  const addDialog = addDialogOpen ? (
    <Suspense fallback={null}>
      <AddAgentDialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}
        search={addSearch}
        onSearchChange={setAddSearch}
        availableAccounts={availableAccounts}
        loading={accountsLoading}
        formatAmount={formatAmount}
        onAdd={handleAddAgent}
      />
    </Suspense>
  ) : null;

  // Phones show one screen at a time: the agent list, then the selected agent's statement.
  if (isPhone) {
    return (
      <div className="flex min-w-0 flex-col gap-3 bg-background" data-testid="agents-phone-layout">
        {statementPanel ?? listPanel}
        {addDialog}
      </div>
    );
  }

  return (
    // Below md the panes stack: the list is a bounded pane above the statement.
    <div className="flex h-full min-w-0 gap-3 bg-background p-3 max-md:h-auto max-md:min-h-full max-md:flex-col max-md:overflow-visible max-md:p-0">
      {/* ── Left panel — agent list ─────────────────────────────────────── */}
      {listPanel}

      {/* ── Right panel — statement ─────────────────────────────────────── */}
      <div className="min-w-0 flex-1 overflow-y-auto max-md:w-full max-md:overflow-visible">
        {!selectedAccount ? (
          <div className="flex h-full min-h-72 items-center justify-center rounded-2xl border border-border bg-white shadow-sm dark:border-blue-400/20 dark:bg-card">
            <div className="flex max-w-xs flex-col items-center gap-4 px-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                <BookOpen className="h-8 w-8" />
              </div>
              <div>
                <p className="text-base font-semibold">No agent selected</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Pick an agent from the list to view their ledger statement
                </p>
              </div>
            </div>
          </div>
        ) : (
          statementPanel
        )}
      </div>

      {/* ── Add account dialog ──────────────────────────────────────────── */}
      {addDialog}
    </div>
  );
}

function buildStatementError(
  transactionsQuery: ReturnType<typeof useAgentLedger>["transactionsQuery"],
  openingBalanceFailed: boolean
) {
  return transactionsQuery.isError
    ? (transactionsQuery.error?.message ?? "Could not load statement transactions")
    : openingBalanceFailed
      ? "Could not load the opening balance"
      : undefined;
}
