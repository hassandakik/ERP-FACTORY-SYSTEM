import { useSelectedAgentWallet } from "./useSelectedAgentWallet";

import { searchAny } from "@shared/searchNormalization";
/**
 * Agent Ledger page.
 *
 * Composes the agent list panel, the statement panel, and the add-account
 * dialog; data access lives in pages/agents/useAgentLedger.ts, statement
 * math in pages/agents/agentStatementMath.ts, and Excel export in
 * pages/agents/agentStatementExcel.ts.
 */
import { useState, useCallback, useMemo, Suspense } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";

import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { PeriodFilterValue, getDefaultPeriodValue } from "@/components/ui/period-filter";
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
import { LedgerEmptyDetail } from "./LedgerEmptyDetail";
import { voidAsync } from "@/lib/voidAsync";
import { buildStatementError } from "./buildStatementError";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";
const AgentStatementPanel = lazy(() =>
  import("./AgentStatementPanel").then((m) => ({ default: m.AgentStatementPanel }))
);
const AddAgentDialog = lazy(() => import("./AddAgentDialog").then((m) => ({ default: m.AddAgentDialog })));

export default function Agents() {
  const { t } = useModuleTranslation(agentsCatalog);
  const { selectedCompany } = useCompany();
  const factoryMode = useAppMode() === "factory";
  const { formatAmount, selectedCurrency, exchangeRate, isMultiCurrency, baseCurrency, displayCurrency } =
    useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();

  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("today"));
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
  } = useAgentLedger(selectedCompany, selectedAccount, periodFilter, setSelectedAccount);

  // Native FX-agent wallet is an independent denomination view; never
  // reinterpret historical USD journal columns as native EUR.
  const selectedFxWallet = useSelectedAgentWallet(selectedCompany, factoryMode, selectedAccount);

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
      toast({ title: t("agents.noDataExport"), variant: "destructive" });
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
    toast({ title: t("agents.exportedSuccessfully") });
  };

  const handleAddAgent = (account: Account) => {
    addMutation.mutate(account);
  };
  const resolveListPanel = () => (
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
              title={t("agents.unableLoadSomeAgent")}
              description={agentAccounts.length > 0 ? t("agents.showingLastLoaded") : undefined}
              actionLabel={t("agents.retry")}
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
        phone={isPhone}
      />
    </div>
  );
  const listPanel = resolveListPanel();
  const heading = (
    <QuietPageHeader title={t("agents.agentListPanel.agentLedger")} subtitle={t("agents.agentLedgerSubtitle")}>
      <Button
        onClick={() => {
          setAddSearch("");
          setAddDialogOpen(true);
        }}
        data-testid="button-add-agent"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("agents.addAccount")}
      </Button>
    </QuietPageHeader>
  );
  const statementPanel = selectedAccount ? (
    <Suspense fallback={<LoadingState title={t("agents.openingAgent")} />}>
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
        {statementPanel ?? (
          <>
            {heading}
            {listPanel}
          </>
        )}
        {addDialog}
      </div>
    );
  }

  return (
    // Below md the panes stack: the list is a bounded pane above the statement.
    <div className="flex h-full min-w-0 flex-col bg-background p-3 max-md:h-auto max-md:min-h-full max-md:flex-col max-md:overflow-visible max-md:p-0">
      {heading}
      <div className="flex min-h-[28rem] min-w-0 flex-1 gap-3 max-md:flex-col">
        {/* ── Left panel — agent list ─────────────────────────────────────── */}
        {listPanel}

        {/* ── Right panel — statement ─────────────────────────────────────── */}
        <div className="min-w-0 flex-1 overflow-y-auto max-md:w-full max-md:overflow-visible">
          {statementPanel ?? (
            <LedgerEmptyDetail title={t("agents.noAgentSelected")} description={t("agents.pickAgentListView")} />
          )}
        </div>
      </div>

      {/* ── Add account dialog ──────────────────────────────────────────── */}
      {addDialog}
    </div>
  );
}
