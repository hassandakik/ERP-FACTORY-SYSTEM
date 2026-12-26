import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Source } from "./FactoryDispatchOrderDashboardTypes";
import { DispatchDashboardHistoryRows } from "./DispatchDashboardHistoryRows";
import type { useFactoryDispatchOrderDashboardState } from "./useFactoryDispatchOrderDashboardState";

type DashboardState = ReturnType<typeof useFactoryDispatchOrderDashboardState>;
type EventRow = DashboardState["historyRows"][number];
const eventColumns = defineLoadedTableColumns(
  ["source", "trip", "event"] as const,
  { source: "Source", trip: "Trip", event: "Event" },
  { source: "text", trip: "text", event: "text" },
  {
    source: (r: EventRow) => r.source,
    trip: (r: EventRow) => r.dispatchId ?? "Order",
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
    "Audit event column filters"
  );
  const shown = complete ? rules.filteredRows : historyRows;
  function renderHistoryFilters() {
    return (
      <div className="flex flex-wrap gap-2">
        <Select
          value={source}
          onValueChange={(v) => {
            setSource(v as Source);
            setExpanded(null);
          }}
        >
          <SelectTrigger aria-label="Activity history source" className="h-9 w-auto text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All activity</SelectItem>
            <SelectItem value="PHYSICAL">Physical scans & dispatch</SelectItem>
            <SelectItem value="FINANCIAL">Financial & invoice</SelectItem>
            <SelectItem value="CLOSURE">Signed truck closures</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={filterTrip}
          onValueChange={(v) => {
            setFilterTrip(v);
            setExpanded(null);
          }}
        >
          <SelectTrigger aria-label="Activity history dispatch" className="h-9 w-auto text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All trucks</SelectItem>
            {value.trips.map((t) => (
              <SelectItem key={t.id} value={String(t.id)}>
                Trip #{t.dispatchNumber}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={() => void history.refetch()} disabled={history.isFetching}>
          <RefreshCw className={"me-1.5 h-4 w-4 " + (history.isFetching ? "animate-spin" : "")} /> Refresh history
        </Button>
      </div>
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
          Load older events
        </Button>
      )
    );
  }
  return (
    <div className="space-y-3">
      {renderHistoryFilters()}
      {history.isPending && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading signed audit history…
        </p>
      )}
      {history.isError && (
        <p className="rounded-lg border border-destructive-soft-border p-3 text-xs text-destructive">
          {history.error instanceof Error ? history.error.message : "Unable to read activity history"}
          <ErrorHelpButton />
        </p>
      )}
      {rules.controls}
      {history.hasNextPage && (
        <p className="text-xs text-muted-foreground">Load all older events before using column filters.</p>
      )}
      {!history.isPending && !shown.length && (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
          No history events match this filter.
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
      <p className="text-[11px] text-muted-foreground">
        Activity is paginated, with original audit events preserved. Excel exports include up to the latest 1,000 events
        and disclose if older history exists.
      </p>
    </div>
  );
}
