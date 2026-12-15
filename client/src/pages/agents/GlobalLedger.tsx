import { useState, Suspense, lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import {
  globalLedgerAccountMatches,
  isGlobalLedgerCompanyType,
  type GlobalLedgerGroupAction,
} from "@shared/globalLedgerPolicy";
import { useCompany } from "@/contexts/CompanyContext";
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
import { API } from "@/lib/api/endpoints";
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

type Ledger = ReturnType<typeof useGlobalLedger>;
type Toast = ReturnType<typeof useToast>["toast"];
type StatementData = NonNullable<Ledger["statement"]["data"]>;
type Statement = ReturnType<typeof buildStatement>;

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : undefined);

function buildStatement(selected: GlobalAccount, data: StatementData) {
  const openingBalance = computeOpeningBalance(selected, true, data.opening);
  const vouchersWithBalance = computeRunningBalances(
    groupTransactions(data.transactions),
    openingBalance,
    selected.type
  );
  return {
    vouchersWithBalance,
    openingBalance,
    closingBalance: computeClosingBalance(vouchersWithBalance, openingBalance),
    ...computePeriodTotals(vouchersWithBalance),
  };
}

async function exportStatementExcel(selected: GlobalAccount, statement: Statement | undefined, toast: Toast) {
  if (!statement) return;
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
    toast({ title: "Export failed", description: errorMessage(error), variant: "destructive" });
  }
}

/** Shared-selection changes with their toasts; a failed change is reported and rethrown to the caller. */
function useGlobalLedgerActions(ledger: Ledger, selectedId: string | null, clearSelection: () => void, toast: Toast) {
  const [importing, setImporting] = useState(false);
  async function changePin(id: string, add: boolean, groupId: string | null = null) {
    try {
      await ledger.updatePin(id, add, groupId);
      if (!add && selectedId === id) clearSelection();
      toast({ title: add ? "Account added to Global Ledger" : "Account removed from Global Ledger" });
    } catch (error) {
      const description = errorMessage(error) ?? "Please try again.";
      toast({ title: "Could not save selection", description, variant: "destructive" });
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
      toast({ title: "Could not move account", description: errorMessage(error), variant: "destructive" });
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
  return { importing, changePin, changeGroup, moveAccount, importPreviousSelections };
}

function visiblePinnedAccounts(
  ledger: Ledger,
  groupFilter: string,
  search: string,
  formatAmount: (n: number) => string
) {
  return ledger.pinned.filter(
    (account) =>
      (groupFilter === "all" || (groupFilter === "ungrouped" ? !account.groupId : account.groupId === groupFilter)) &&
      globalLedgerAccountMatches(search, account, formatAmount(Math.abs(Number(account.balance))))
  );
}

function NoAccountSelected() {
  return (
    <div className="flex h-full min-h-72 items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
      <div className="flex max-w-xs flex-col items-center gap-4 px-4 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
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
  );
}

/** A filter for a group that was deleted meanwhile falls back to all accounts. */
function availableGroupFilter(groupFilter: string, groups: Ledger["groups"]) {
  const known =
    groupFilter === "all" || groupFilter === "ungrouped" || groups.some((group) => group.id === groupFilter);
  return known ? groupFilter : "all";
}

interface DialogsProps {
  ledger: Ledger;
  actions: ReturnType<typeof useGlobalLedgerActions>;
  busy: boolean;
  formatAmount: (value: number) => string;
  companies: GlobalLedgerAccess["companies"];
  pickerCompanyId: number;
  onCompanyChange: (id: number) => void;
  addOpen: boolean;
  onAddOpenChange: (open: boolean) => void;
  addSearch: string;
  onAddSearchChange: (value: string) => void;
  addToGroup: string | null;
  groupsOpen: boolean;
  onGroupsOpenChange: (open: boolean) => void;
}

function GlobalLedgerDialogs({ ledger, actions, busy, formatAmount, addSearch, ...props }: DialogsProps) {
  return (
    <>
      {props.addOpen && ledger.canManage && props.pickerCompanyId > 0 && (
        <Suspense fallback={null}>
          <AddGlobalLedgerDialog
            companies={props.companies}
            companyId={props.pickerCompanyId}
            onCompanyChange={(id) => {
              props.onCompanyChange(id);
              props.onAddSearchChange("");
            }}
            loadError={ledger.pickerError}
            open={props.addOpen}
            onOpenChange={props.onAddOpenChange}
            search={addSearch}
            onSearchChange={props.onAddSearchChange}
            availableAccounts={ledger.available.filter((account) =>
              globalLedgerAccountMatches(addSearch, account, formatAmount(Math.abs(Number(account.balance))))
            )}
            loading={ledger.pickerLoading}
            busy={busy}
            formatAmount={formatAmount}
            onAdd={(account) => actions.changePin(account.id, true, props.addToGroup)}
          />
        </Suspense>
      )}
      {props.groupsOpen && ledger.canManage && (
        <GlobalLedgerGroupDialog
          open={props.groupsOpen}
          onOpenChange={props.onGroupsOpenChange}
          groups={ledger.groups}
          busy={busy}
          onChangeGroup={actions.changeGroup}
        />
      )}
    </>
  );
}

/** The add-account picker: open state, search, and the company it reads (one the user may change). */
function useAccountPickerState(access: GlobalLedgerAccess, activeCompanyId: number) {
  const [addOpen, setAddOpen] = useState(false);
  const [addSearch, setAddSearch] = useState("");
  const mutableCompanies = access.companies.filter((company) => company.canManage);
  const [companyId, setCompanyId] = useState(
    mutableCompanies.some((c) => c.id === activeCompanyId) ? activeCompanyId : (mutableCompanies[0]?.id ?? 0)
  );
  const pickerCompanyId = mutableCompanies.some((c) => c.id === companyId) ? companyId : (mutableCompanies[0]?.id ?? 0);
  return { mutableCompanies, pickerCompanyId, setCompanyId, addOpen, setAddOpen, addSearch, setAddSearch };
}

function GlobalLedgerWorkspace({ activeCompanyId, access }: { activeCompanyId: number; access: GlobalLedgerAccess }) {
  const { formatHistoricalBaseAmount: formatAmount } = useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const phone = useErpPhoneLayout();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("today"));
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [groupsOpen, setGroupsOpen] = useState(false);
  const { mutableCompanies, pickerCompanyId, setCompanyId, addOpen, setAddOpen, addSearch, setAddSearch } =
    useAccountPickerState(access, activeCompanyId);
  useDateJump((date) => setPeriod({ fromDate: date, toDate: date, preset: "custom" }));
  useEscapeBack(selectedId ? () => setSelectedId(null) : null, { priority: "layer" });
  const ledger = useGlobalLedger(activeCompanyId, access, pickerCompanyId, addOpen, selectedId, period);
  const actions = useGlobalLedgerActions(ledger, selectedId, () => setSelectedId(null), toast);
  const effectiveGroupFilter = availableGroupFilter(groupFilter, ledger.groups);
  const addToGroup =
    effectiveGroupFilter !== "all" && effectiveGroupFilter !== "ungrouped" ? effectiveGroupFilter : null;
  const busy = actions.importing || ledger.saving;
  const selected = ledger.selected;
  const query = ledger.statement;
  const statement = selected && query.data && !query.isError ? buildStatement(selected, query.data) : undefined;
  const list = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <GlobalLedgerListPanel
        agentAccounts={visiblePinnedAccounts(ledger, effectiveGroupFilter, search, formatAmount)}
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
        onRemove={(id) => actions.changePin(id, false)}
        onMove={actions.moveAccount}
        groups={ledger.groups}
        groupFilter={effectiveGroupFilter}
        onGroupFilterChange={setGroupFilter}
        canManage={ledger.canManage}
        canAdd={ledger.canManage && mutableCompanies.length > 0}
        busy={busy}
        onManageGroups={() => setGroupsOpen(true)}
        legacyCount={ledger.legacyCount}
        onImport={actions.importPreviousSelections}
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
        onExportExcel={() => void (!query.isError && exportStatementExcel(selected, statement, toast))}
        onClearAccount={() => setSelectedId(null)}
        formatAmount={formatAmount}
        formatDisplayDate={formatDisplayDate}
        phone={phone}
      />
    </Suspense>
  ) : null;
  const dialogs = (
    <GlobalLedgerDialogs
      ledger={ledger}
      actions={actions}
      busy={busy}
      formatAmount={formatAmount}
      companies={mutableCompanies}
      pickerCompanyId={pickerCompanyId}
      onCompanyChange={setCompanyId}
      addOpen={addOpen}
      onAddOpenChange={setAddOpen}
      addSearch={addSearch}
      onAddSearchChange={setAddSearch}
      addToGroup={addToGroup}
      groupsOpen={groupsOpen}
      onGroupsOpenChange={setGroupsOpen}
    />
  );
  if (phone)
    return (
      <div className="flex min-w-0 flex-col gap-3 bg-background">
        {detail ?? list}
        {dialogs}
      </div>
    );
  return (
    <>
      <GlobalLedgerSplitPane userId={access.userId} list={list}>
        {detail ?? <NoAccountSelected />}
      </GlobalLedgerSplitPane>
      {dialogs}
    </>
  );
}
