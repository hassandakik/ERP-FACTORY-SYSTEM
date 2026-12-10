// Extracted from ./FactoryDispatchOrderDashboard.tsx
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import type { Source } from "./FactoryDispatchOrderDashboardTypes";
import { DispatchDashboardHistoryRows } from "./DispatchDashboardHistoryRows";
import type { useFactoryDispatchOrderDashboardState } from "./useFactoryDispatchOrderDashboardState";

type DashboardState = ReturnType<typeof useFactoryDispatchOrderDashboardState>;

/** History tab: source and truck filters, paginated signed audit events. */
export function DispatchDashboardHistoryPanel({
  date,
  expanded,
  filterTrip,
  history,
  historyRows,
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
> & { value: NonNullable<DashboardState["value"]> }) {
  return (
    <div className="space-y-3">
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
      {history.isPending && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading signed audit history…
        </p>
      )}
      {history.isError && (
        <p className="rounded-lg border border-destructive-soft-border p-3 text-xs text-destructive">
          {history.error instanceof Error ? history.error.message : "Unable to read activity history"}
        </p>
      )}
      {!history.isPending && !historyRows.length && (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
          No history events match this filter.
        </p>
      )}
      <DispatchDashboardHistoryRows
        date={date}
        expanded={expanded}
        historyRows={historyRows}
        label={label}
        setExpanded={setExpanded}
      />
      {history.hasNextPage && (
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
      )}
      <p className="text-[11px] text-muted-foreground">
        Activity is paginated, with original audit events preserved. Excel exports include up to the latest 1,000 events
        and disclose if older history exists.
      </p>
    </div>
  );
}
