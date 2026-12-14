import { useState, Suspense, lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import {
  globalLedgerAccountMatches,
  isGlobalLedgerCompanyType,
  type GlobalLedgerGroupAction,
} from "@shared/globalLedgerPolicy";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useDateJump } from "@/hooks/use-date-jump";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import {
  computeClosingBalance,
  computeOpeningBalance,
  computePeriodTotals,
  computeRunningBalances,
  groupTransactions,
} from "./agentStatementMath";
import { fetchGlobalLedger, useGlobalLedger, type GlobalLedgerAccess, type GlobalAccount } from "./useGlobalLedger";
import { GlobalLedgerListPanel } from "./GlobalLedgerListPanel";
import { GlobalLedgerSplitPane } from "./GlobalLedgerSplitPane";
import { GlobalLedgerGroupDialog } from "./GlobalLedgerGroupDialog";
const AgentStatementPanel = lazy(() =>
  import("./AgentStatementPanel").then((m) => ({ default: m.AgentStatementPanel }))
);
const AddGlobalLedgerDialog = lazy(() =>
  import("./AddGlobalLedgerDialog").then((m) => ({ default: m.AddGlobalLedgerDialog }))
);

export default function GlobalLedger() {
  const { selectedCompany } = useCompany();
  const mode = useAppMode();
  const eligible = mode !== "factory" && isGlobalLedgerCompanyType(selectedCompany?.companyType);
  const access = useQuery({
    queryKey: [API.globalLedger.companies.path, selectedCompany?.id],
    queryFn: ({ signal }) => fetchGlobalLedger<GlobalLedgerAccess>(API.globalLedger.companies.path, signal),
    enabled: eligible,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchInterval: 60_000,
  });
  if (!eligible || !selectedCompany) return <ErrorState title="Global Ledger is unavailable in this workspace" />;
  if (access.isError)
    return (
      <ErrorState
        title="Unable to open Global Ledger"
        description={access.error.message}
        actionLabel="Retry"
        onAction={() => void access.refetch()}
      />
    );
  if (!access.data || access.isLoading) return <LoadingState title="Opening Global Ledger…" />;
  return (
    <GlobalLedgerWorkspace
      key={access.data.userId + ":" + selectedCompany.id}
      activeCompanyId={selectedCompany.id}
      access={access.data}
    />
  );
}

function GlobalLedgerWorkspace({ activeCompanyId, access }: { activeCompanyId: number; access: GlobalLedgerAccess }) {
  const { formatHistoricalBaseAmount: formatAmount } = useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const phone = useErpPhoneLayout();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("today"));
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [addSearch, setAddSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const mutableCompanies = access.companies.filter((company) => company.canManage);
  const [companyId, setCompanyId] = useState(
    mutableCompanies.some((c) => c.id === activeCompanyId) ? activeCompanyId : (mutableCompanies[0]?.id ?? 0)
  );
  const pickerCompanyId = mutableCompanies.some((c) => c.id === companyId) ? companyId : (mutableCompanies[0]?.id ?? 0);
  useDateJump((date) => setPeriod({ fromDate: date, toDate: date, preset: "custom" }));
  useEscapeBack(selectedId ? () => setSelectedId(null) : null, { priority: "layer" });
  const ledger = useGlobalLedger(activeCompanyId, access, pickerCompanyId, addOpen, selectedId, period);
  const effectiveGroupFilter =
    groupFilter === "all" || groupFilter === "ungrouped" || ledger.groups.some((group) => group.id === groupFilter)
      ? groupFilter
      : "all";
  const busy = importing || ledger.saving;
  const selected = ledger.selected;
  const query = ledger.statement;
  const statement =
    selected && query.data && !query.isError
      ? (() => {
          const openingBalance = computeOpeningBalance(selected, true, query.data.opening);
          const vouchersWithBalance = computeRunningBalances(
            groupTransactions(query.data.transactions),
            openingBalance,
            selected.type
          );
          return {
            vouchersWithBalance,
            openingBalance,
            closingBalance: computeClosingBalance(vouchersWithBalance, openingBalance),
            ...computePeriodTotals(vouchersWithBalance),
          };
        })()
      : undefined;
  async function changePin(id: string, add: boolean, groupId: string | null = null) {
    try {
      await ledger.updatePin(id, add, groupId);
      if (!add && selectedId === id) setSelectedId(null);
      toast({ title: add ? "Account added to Global Ledger" : "Account removed from Global Ledger" });
    } catch (error) {
      toast({
        title: "Could not save selection",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
      throw error;
    }
  }
  async function changeGroup(change: GlobalLedgerGroupAction) {
    await ledger.changeGroup(change);
    toast({ title: "Shared account groups updated" });
  }
  async function moveAccount(id: string, groupId: string | null) {
    try {
      await ledger.movePin(id, groupId);
    } catch (error) {
      toast({
        title: "Could not move account",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
      throw error;
    }
  }
  async function importPreviousSelections() {
    setImporting(true);
    try {
      await ledger.importPreviousSelections();
      toast({ title: "Previous selections shared" });
    } finally {
      setImporting(false);
    }
  }
  async function exportExcel() {
    if (!selected || !statement || query.isError) return;
    try {
      const { buildAgentStatementExcelRows, exportAgentStatementExcel } = await import("./agentStatementExcel");
      const account = { ...selected, name: selected.sourceCompanyName + " - " + selected.name };
      const rows = buildAgentStatementExcelRows({
        account,
        vouchersWithBalance: statement.vouchersWithBalance,
        openingBalance: statement.openingBalance,
        projectAmount: (value) => value,
        fxNote: null,
      });
      await exportAgentStatementExcel(account, rows, "USD");
      toast({ title: "Exported successfully" });
    } catch (error) {
      toast({
        title: "Export failed",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    }
  }
  const list = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <GlobalLedgerListPanel
        agentAccounts={ledger.pinned.filter(
          (account) =>
            (effectiveGroupFilter === "all" ||
              (effectiveGroupFilter === "ungrouped" ? !account.groupId : account.groupId === effectiveGroupFilter)) &&
            globalLedgerAccountMatches(search, account, formatAmount(Math.abs(Number(account.balance))))
        )}
        hasAnyAgents={ledger.pins.length > 0}
        loading={ledger.loading}
        loadError={
          ledger.loadError ? (
            <ErrorState title="Unable to load some accounts" actionLabel="Retry" onAction={ledger.retry} />
          ) : undefined
        }
        search={search}
        onSearchChange={setSearch}
        selectedAccountId={selected?.id ?? null}
        onSelect={(account: GlobalAccount) => setSelectedId(account.id)}
        onRemove={(id) => changePin(id, false)}
        onMove={moveAccount}
        groups={ledger.groups}
        groupFilter={effectiveGroupFilter}
        onGroupFilterChange={setGroupFilter}
        canManage={ledger.canManage}
        canAdd={ledger.canManage && mutableCompanies.length > 0}
        busy={busy}
        onManageGroups={() => setGroupsOpen(true)}
        legacyCount={ledger.legacyCount}
        onImport={importPreviousSelections}
        formatAmount={formatAmount}
        onOpenAddDialog={() => {
          setAddSearch("");
          setAddOpen(true);
        }}
        phone={phone}
      />
      {!ledger.loading && ledger.unavailableCount > 0 && (
        <p className="text-xs text-muted-foreground px-2">
          Some saved accounts are unavailable or no longer permitted.
        </p>
      )}
    </div>
  );
  const detail = selected ? (
    <Suspense fallback={<LoadingState title="Opening account statement…" />}>
      <AgentStatementPanel
        companyName={selected.sourceCompanyName}
        selectedAccount={selected}
        periodFilter={period}
        onPeriodChange={setPeriod}
        statement={statement}
        statementLoading={query.isLoading}
        statementError={query.isError ? query.error.message : undefined}
        retryStatement={() => void query.refetch()}
        retryingStatement={query.isFetching}
        onExportExcel={() => void exportExcel()}
        onClearAccount={() => setSelectedId(null)}
        formatAmount={formatAmount}
        formatDisplayDate={formatDisplayDate}
        phone={phone}
      />
    </Suspense>
  ) : null;
  const dialog =
    addOpen && ledger.canManage && pickerCompanyId > 0 ? (
      <Suspense fallback={null}>
        <AddGlobalLedgerDialog
          companies={mutableCompanies}
          companyId={pickerCompanyId}
          onCompanyChange={(id) => {
            setCompanyId(id);
            setAddSearch("");
          }}
          loadError={ledger.pickerError}
          open={addOpen}
          onOpenChange={setAddOpen}
          search={addSearch}
          onSearchChange={setAddSearch}
          availableAccounts={ledger.available.filter((account) =>
            globalLedgerAccountMatches(addSearch, account, formatAmount(Math.abs(Number(account.balance))))
          )}
          loading={ledger.pickerLoading}
          busy={busy}
          formatAmount={formatAmount}
          onAdd={(account) =>
            changePin(
              account.id,
              true,
              effectiveGroupFilter !== "all" && effectiveGroupFilter !== "ungrouped" ? effectiveGroupFilter : null
            )
          }
        />
      </Suspense>
    ) : null;
  const groupsDialog =
    groupsOpen && ledger.canManage ? (
      <GlobalLedgerGroupDialog
        open={groupsOpen}
        onOpenChange={setGroupsOpen}
        groups={ledger.groups}
        busy={busy}
        onChangeGroup={changeGroup}
      />
    ) : null;
  if (phone)
    return (
      <div className="flex min-w-0 flex-col gap-3 bg-background">
        {detail ?? list}
        {dialog}
        {groupsDialog}
      </div>
    );
  return (
    <>
      <GlobalLedgerSplitPane userId={access.userId} list={list}>
        {detail ?? (
          <div className="flex h-full min-h-72 items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
            <div className="flex max-w-xs flex-col items-center gap-4 px-4 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                <BookOpen className="h-8 w-8" />
              </div>
              <div>
                <p className="text-base font-semibold">No account selected</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Pick an account from the list to view its ledger statement.
                </p>
              </div>
            </div>
          </div>
        )}
      </GlobalLedgerSplitPane>
      {dialog}
      {groupsDialog}
    </>
  );
}
