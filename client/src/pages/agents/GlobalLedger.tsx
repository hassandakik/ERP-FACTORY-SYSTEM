import { useState, Suspense, lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import { searchAny } from "@shared/searchNormalization";
import { isGlobalLedgerCompanyType } from "@shared/globalLedgerPolicy";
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
  const [companyId, setCompanyId] = useState(
    access.companies.some((c) => c.id === activeCompanyId) ? activeCompanyId : (access.companies[0]?.id ?? 0)
  );
  useDateJump((date) => setPeriod({ fromDate: date, toDate: date, preset: "custom" }));
  useEscapeBack(selectedId ? () => setSelectedId(null) : null, { priority: "layer" });
  const ledger = useGlobalLedger(activeCompanyId, access, companyId, addOpen, selectedId, period);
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
  function changePin(id: string, add: boolean) {
    try {
      ledger.updatePin(id, add);
      if (!add && selectedId === id) setSelectedId(null);
      toast({ title: add ? "Account added to Global Ledger" : "Account removed from Global Ledger" });
    } catch (error) {
      toast({
        title: "Could not save selection",
        description: error instanceof Error ? error.message : "Browser storage unavailable.",
        variant: "destructive",
      });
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
    <div
      className={
        phone ? "flex w-full min-w-0 flex-col gap-2" : "flex w-80 shrink-0 min-w-0 flex-col gap-2 max-md:w-full"
      }
    >
      <GlobalLedgerListPanel
        agentAccounts={ledger.pinned.filter((a) => searchAny(search, a.name, a.code, a.sourceCompanyName))}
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
  const dialog = addOpen ? (
    <Suspense fallback={null}>
      <AddGlobalLedgerDialog
        companies={access.companies}
        companyId={companyId}
        onCompanyChange={(id) => {
          setCompanyId(id);
          setAddSearch("");
        }}
        loadError={ledger.pickerError}
        open={addOpen}
        onOpenChange={setAddOpen}
        search={addSearch}
        onSearchChange={setAddSearch}
        availableAccounts={ledger.available.filter((a) => searchAny(addSearch, a.name, a.code, a.type))}
        loading={ledger.pickerLoading}
        formatAmount={formatAmount}
        onAdd={(account) => changePin(account.id, true)}
      />
    </Suspense>
  ) : null;
  if (phone)
    return (
      <div className="flex min-w-0 flex-col gap-3 bg-background">
        {detail ?? list}
        {dialog}
      </div>
    );
  return (
    <div className="flex h-full min-w-0 gap-3 bg-background p-3 max-md:h-auto max-md:min-h-full max-md:flex-col max-md:overflow-visible max-md:p-0">
      {list}
      <div className="min-w-0 flex-1 overflow-y-auto max-md:w-full max-md:overflow-visible">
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
      </div>
      {dialog}
    </div>
  );
}
