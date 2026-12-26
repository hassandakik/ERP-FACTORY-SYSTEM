import { ErrorText } from "@/components/error-help/ErrorText";
import { labelSet } from "@/i18n/labelSet";
import { DispatchHistoryFilters, type DashboardState } from "./DispatchHistoryFilters";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DispatchDashboardHistoryRows } from "./DispatchDashboardHistoryRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

type EventRow = DashboardState["historyRows"][number];
const eventColumns = defineLoadedTableColumns(
  ["source", "trip", "event"] as const,
  labelSet(
    { source: "factory-loading.source", trip: "factory-loading.trip", event: "factory-loading.event" },
    factoryLoadingText
  ),
  { source: "text", trip: "text", event: "text" },
  {
    source: (r: EventRow) => r.source,
    trip: (r: EventRow) => r.dispatchId ?? factoryLoadingText("factory-loading.order"),
    event: (r: EventRow) => r.eventType,
  }
);

/** History tab: source and truck filters, paginated signed audit events. */
export function DispatchDashboardHistoryPanel({
  date,
  expanded,
  filterTrip,
  history,
  historyRows,
  filterScope,
  canFilter,
  label,
  setExpanded,
  setFilterTrip,
  setSource,
  source,
  value,
}: Pick<
  DashboardState,
  | "date"
  | "expanded"
  | "filterTrip"
  | "history"
  | "historyRows"
  | "label"
  | "setExpanded"
  | "setFilterTrip"
  | "setSource"
  | "source"
> & { value: NonNullable<DashboardState["value"]>; filterScope: string; canFilter: boolean }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const pages = history.data?.pages ?? [];
  const complete =
    canFilter &&
    history.isSuccess &&
    !history.isError &&
    !history.isPlaceholderData &&
    !history.hasNextPage &&
    pages[pages.length - 1]?.hasMore === false &&
    new Set(historyRows.map((r) => r.source + ":" + r.id)).size === historyRows.length;
  const rules = useToolbarColumnRules(
    complete ? historyRows : [],
    eventColumns,
    JSON.stringify([filterScope, source, filterTrip, complete]),
    "dispatch-overview-history",
    t("factory-loading.auditEventColumnFilters")
  );
  const shown = complete ? rules.filteredRows : historyRows;
  function renderHistoryFilters() {
    return (
      <DispatchHistoryFilters
        source={source}
        setSource={setSource}
        setExpanded={setExpanded}
        filterTrip={filterTrip}
        setFilterTrip={setFilterTrip}
        value={value}
        history={history}
      />
    );
  }
  function renderLoadMore() {
    return (
      history.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void history.fetchNextPage()}
          disabled={history.isFetchingNextPage}
          className="w-full"
        >
          {history.isFetchingNextPage && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
          {t("factory-loading.loadOlderEvents")}
        </Button>
      )
    );
  }
  return (
    <div className="space-y-3">
      {renderHistoryFilters()}
      {history.isPending && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingSignedAuditHistory")}
        </p>
      )}
      {history.isError && (
        <ErrorText className="rounded-lg border border-destructive-soft-border p-3 text-xs text-destructive">
          {history.error instanceof Error ? history.error.message : t("factory-loading.unableToReadActivity")}
        </ErrorText>
      )}
      {rules.controls}
      {history.hasNextPage && (
        <p className="text-xs text-muted-foreground">{t("factory-loading.loadAllOlderEvents")}</p>
      )}
      {!history.isPending && !shown.length && (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
          {t("factory-loading.noHistoryEventsMatch")}
        </p>
      )}
      <DispatchDashboardHistoryRows
        date={date}
        expanded={expanded}
        historyRows={shown}
        label={label}
        setExpanded={setExpanded}
      />
      {renderLoadMore()}
      <p className="text-[11px] text-muted-foreground">{t("factory-loading.activityIsPaginatedWith")}</p>
    </div>
  );
}
