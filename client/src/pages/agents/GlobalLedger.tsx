import { useState, Suspense, type ReactNode } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useQuery } from "@tanstack/react-query";
import { globalLedgerAccountMatches, isGlobalLedgerCompanyType } from "@shared/globalLedgerPolicy";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";

import { fetchGlobalLedger, useGlobalLedger, type GlobalLedgerAccess, type GlobalAccount } from "./useGlobalLedger";
import { GlobalLedgerListPanel } from "./GlobalLedgerListPanel";
import { GlobalLedgerFigures, GlobalLedgerHeading } from "./GlobalLedgerHeading";
import { LedgerEmptyDetail } from "./LedgerEmptyDetail";
import { buildGlobalLedgerStatement, useGlobalLedgerActions } from "./useGlobalLedgerActions";
import { GlobalLedgerSplitPane } from "./GlobalLedgerSplitPane";
import { GlobalLedgerGroupDialog } from "./GlobalLedgerGroupDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsCatalog } from "@/i18n/catalog/agents";
const AgentStatementPanel = lazy(() =>
  import("./AgentStatementPanel").then((m) => ({ default: m.AgentStatementPanel }))
);
const AddGlobalLedgerDialog = lazy(() =>
  import("./AddGlobalLedgerDialog").then((m) => ({ default: m.AddGlobalLedgerDialog }))
);

export default function GlobalLedger() {
  const { t } = useModuleTranslation(agentsCatalog);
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
  if (!eligible || !selectedCompany) return <ErrorState title={t("agents.globalLedger")} />;
  if (access.isError)
    return (
      <ErrorState
        title={t("agents.unableOpenGlobal")}
        description={access.error.message}
        actionLabel={t("agents.retry")}
        onAction={() => void access.refetch()}
      />
    );
  if (!access.data || access.isLoading) return <LoadingState title={t("agents.openingGlobalLedger")} />;
  return (
    <GlobalLedgerWorkspace
      key={access.data.userId + ":" + selectedCompany.id}
      activeCompanyId={selectedCompany.id}
      access={access.data}
    />
  );
}

function GlobalLedgerWorkspace({ activeCompanyId, access }: { activeCompanyId: number; access: GlobalLedgerAccess }) {
  const { t } = useModuleTranslation(agentsCatalog);
  const { formatHistoricalBaseAmount: formatAmount } = useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();
  const phone = useErpPhoneLayout();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("today"));
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState("all");
  const [groupsOpen, setGroupsOpen] = useState(false);
  const mutableCompanies = access.companies.filter((company) => company.canManage);
  const [companyId, setCompanyId] = useState(() => pickCompany(mutableCompanies, activeCompanyId));
  const pickerCompanyId = pickCompany(mutableCompanies, companyId);
  useEscapeBack(selectedId ? () => setSelectedId(null) : null, { priority: "layer" });
  const ledger = useGlobalLedger(activeCompanyId, access, pickerCompanyId, addOpen, selectedId, period);
  const effectiveGroupFilter = effectiveGroupFilterFor(groupFilter, ledger.groups);
  const selected = ledger.selected;
  const query = ledger.statement;
  const renderSelectedAccount = () =>
    selected && query.data && !query.isError ? buildGlobalLedgerStatement(selected, query.data) : undefined;
  const statement = renderSelectedAccount();
  const actions = useGlobalLedgerActions({ ledger, selectedId, clearSelection: () => setSelectedId(null), statement });
  const busy = actions.busy;
  const accountSelection = {
    search,
    onSearchChange: setSearch,
    selectedAccountId: selected?.id ?? null,
    onSelect: (account: GlobalAccount) => setSelectedId(account.id),
    groups: ledger.groups,
    groupFilter: effectiveGroupFilter,
    onGroupFilterChange: setGroupFilter,
  };

  const list = renderLedgerList();
  const heading = (
    <>
      <GlobalLedgerHeading
        canManage={ledger.canManage}
        canAdd={ledger.canManage && mutableCompanies.length > 0}
        busy={busy}
        onManageGroups={() => setGroupsOpen(true)}
        onOpenAddDialog={() => setAddOpen(true)}
      />
      {!ledger.loading && <GlobalLedgerFigures accounts={ledger.pinned} formatAmount={formatAmount} />}
    </>
  );
  const detail = selected ? (
    <Suspense fallback={<LoadingState title={t("agents.openingAccount")} />}>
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
        onExportExcel={actions.exportExcel}
        onClearAccount={() => setSelectedId(null)}
        formatAmount={formatAmount}
        formatDisplayDate={formatDisplayDate}
        phone={phone}
      />
    </Suspense>
  ) : null;
  const dialog =
    addOpen && ledger.canManage && pickerCompanyId > 0 ? (
      <GlobalLedgerAddDialog
        {...{ ledger, busy, formatAmount, onOpenChange: setAddOpen }}
        companies={mutableCompanies}
        companyId={pickerCompanyId}
        onCompanyChange={setCompanyId}
        onAdd={(account) => actions.changePin(account.id, true, addTargetGroup(effectiveGroupFilter))}
      />
    ) : null;
  const groupsDialog =
    groupsOpen && ledger.canManage ? (
      <GlobalLedgerGroupDialog
        open={groupsOpen}
        onOpenChange={setGroupsOpen}
        groups={ledger.groups}
        busy={busy}
        onChangeGroup={actions.changeGroup}
      />
    ) : null;
  return (
    <GlobalLedgerLayout userId={access.userId} phone={phone} heading={heading} list={list} detail={detail}>
      {dialog}
      {groupsDialog}
    </GlobalLedgerLayout>
  );

  function renderLedgerList() {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        <GlobalLedgerListPanel
          agentAccounts={visibleGlobalAccounts(ledger.pinned, effectiveGroupFilter, search, formatAmount)}
          hasAnyAgents={ledger.pins.length > 0}
          loading={ledger.loading}
          loadError={
            ledger.loadError ? (
              <ErrorState title={t("agents.unableLoadSome")} actionLabel={t("agents.retry")} onAction={ledger.retry} />
            ) : undefined
          }
          {...accountSelection}
          onRemove={(id) => actions.changePin(id, false)}
          onMove={actions.moveAccount}
          canManage={ledger.canManage}
          busy={busy}
          legacyCount={ledger.legacyCount}
          onImport={actions.importPreviousSelections}
          formatAmount={formatAmount}
          phone={phone}
        />
        {!ledger.loading && ledger.unavailableCount > 0 && (
          <p className="text-xs text-muted-foreground px-2">{t("agents.someSavedAccounts")}</p>
        )}
      </div>
    );
  }
}

/** A phone shows the list or the open account; wider screens show both side by side. */
function GlobalLedgerLayout({
  userId,
  phone,
  heading,
  list,
  detail,
  children,
}: {
  userId: GlobalLedgerAccess["userId"];
  phone: boolean;
  heading: ReactNode;
  list: ReactNode;
  detail: ReactNode;
  children: ReactNode;
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  if (phone)
    return (
      <div className="flex min-w-0 flex-col gap-3 bg-background">
        {detail ?? (
          <>
            {heading}
            {list}
          </>
        )}
        {children}
      </div>
    );
  return (
    <div className="flex h-full min-w-0 flex-col bg-background p-3 max-md:h-auto max-md:min-h-full max-md:p-0">
      {heading}
      <div className="min-h-[28rem] min-w-0 flex-1">
        <GlobalLedgerSplitPane userId={userId} list={list}>
          {detail ?? (
            <LedgerEmptyDetail title={t("agents.noAccountSelected")} description={t("agents.pickAccountListView")} />
          )}
        </GlobalLedgerSplitPane>
      </div>
      {children}
    </div>
  );
}

function effectiveGroupFilterFor(groupFilter: string, groups: readonly { id: string }[]) {
  if (groupFilter === "all" || groupFilter === "ungrouped") return groupFilter;
  return groups.some((group) => group.id === groupFilter) ? groupFilter : "all";
}

/** A new account joins the group being viewed; All and Ungrouped add it without a group. */
function addTargetGroup(groupFilter: string): string | null {
  return groupFilter !== "all" && groupFilter !== "ungrouped" ? groupFilter : null;
}

function inGroup(account: GlobalAccount, groupFilter: string) {
  if (groupFilter === "all") return true;
  return groupFilter === "ungrouped" ? !account.groupId : account.groupId === groupFilter;
}

function visibleGlobalAccounts(
  accounts: GlobalAccount[],
  groupFilter: string,
  search: string,
  formatAmount: (value: number) => string
) {
  return accounts.filter(
    (account) =>
      inGroup(account, groupFilter) &&
      globalLedgerAccountMatches(search, account, formatAmount(Math.abs(Number(account.balance))))
  );
}

/** The picker owns its search, so it starts empty each time it opens and on every company change. */
function GlobalLedgerAddDialog(props: {
  ledger: ReturnType<typeof useGlobalLedger>;
  companies: GlobalLedgerAccess["companies"];
  companyId: number;
  onCompanyChange: (id: number) => void;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  formatAmount: (value: number) => string;
  onAdd: (account: GlobalAccount) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  return (
    <Suspense fallback={null}>
      <AddGlobalLedgerDialog
        {...{
          companies: props.companies,
          companyId: props.companyId,
          busy: props.busy,
          formatAmount: props.formatAmount,
          onAdd: props.onAdd,
          onOpenChange: props.onOpenChange,
          search,
        }}
        onCompanyChange={(id) => {
          props.onCompanyChange(id);
          setSearch("");
        }}
        loadError={props.ledger.pickerError}
        open
        onSearchChange={setSearch}
        availableAccounts={props.ledger.available.filter((account) =>
          globalLedgerAccountMatches(search, account, props.formatAmount(Math.abs(Number(account.balance))))
        )}
        loading={props.ledger.pickerLoading}
      />
    </Suspense>
  );
}
function pickCompany(companies: readonly { id: number }[], id: number) {
  return companies.some((company) => company.id === id) ? id : (companies[0]?.id ?? 0);
}
