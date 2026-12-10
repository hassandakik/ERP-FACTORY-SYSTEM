import { AlignJustify, ChevronDown, ChevronRight, History, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";

import type { StockEntryHistoryProps } from "./types";
import { DetailedHistoryTable } from "./DetailedHistoryTable";
import { HistoryFilters } from "./HistoryFilters";
import { formatDailyNum } from "./utils";
import { useStockEntryHistoryModel } from "./StockEntryHistoryModel";
import { StockEntryHistoryWorkerEntries } from "./StockEntryHistoryWorkerEntries";
import { activationProps } from "@/lib/keyboardActivation";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export default function StockEntryHistory({ onActiveDateChange }: StockEntryHistoryProps = {}) {
  const seh = useStockEntryHistoryModel({ onActiveDateChange });

  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center h-8 w-8 rounded-xl bg-linear-to-br from-sky-500/30 to-sky-600/10 border border-sky-500/25 shrink-0">
            <History className="h-4 w-4 text-sky-500" />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">Stock Entry History</h2>
            <p className="text-xs text-muted-foreground leading-tight">Browse recorded bale entries</p>
          </div>
        </div>

        <div className="flex items-center bg-muted rounded-lg p-0.5 gap-0.5">
          <Button
            variant={seh.viewMode === "condensed" ? "default" : "ghost"}
            size="sm"
            className="h-7 px-2.5 text-xs rounded-md"
            onClick={() => seh.setViewMode("condensed")}
            data-testid="button-view-condensed"
            data-remote-control-safe="true"
            data-remote-control-action="toggle-view"
          >
            <AlignJustify className="w-3 h-3 me-1" /> Condensed
          </Button>
          <Button
            variant={seh.viewMode === "detailed" ? "default" : "ghost"}
            size="sm"
            className="h-7 px-2.5 text-xs rounded-md"
            onClick={() => seh.setViewMode("detailed")}
            data-testid="button-view-detailed"
            data-remote-control-safe="true"
            data-remote-control-action="toggle-view"
          >
            <List className="w-3 h-3 me-1" /> Detailed
          </Button>
        </div>
      </div>

      <HistoryFilters
        fromDate={seh.fromDate}
        toDate={seh.toDate}
        onFromDateChange={seh.setFromDate}
        onToDateChange={seh.setToDate}
        selectedWorkerId={seh.selectedWorkerId}
        onWorkerChange={(workerId) => {
          seh.setSelectedWorkerId(workerId);
          if (workerId !== "all") seh.setViewMode("detailed");
        }}
        workers={seh.workers}
        groups={seh.groups}
        search={seh.search}
        onSearchChange={seh.setSearch}
        includeUnassigned={seh.includeUnassigned}
        onIncludeUnassignedChange={seh.setIncludeUnassigned}
      />
      {!seh.dateRangeValid && (
        <p className="text-xs text-destructive">Choose a valid From and To date (From must be on or before To).</p>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-muted border-slate-500/20">
          <span className="text-xs font-semibold text-muted-foreground">Groups</span>
          <span className="text-sm font-bold tabular-nums text-muted-foreground">
            {(seh.firstPage?.total ?? seh.groups.length).toLocaleString()}
          </span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-success-soft border-success-soft-border">
          <span className="text-xs font-semibold text-success-soft-foreground">Bales</span>
          <span className="text-sm font-bold tabular-nums text-success-soft-foreground">
            {(seh.firstPage?.totalBales ?? seh.totalBales).toLocaleString()}
          </span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-sky-500/10 border-sky-500/20">
          <span className="text-xs font-semibold text-sky-500">Weight</span>
          <span className="text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
            {formatDailyNum(seh.firstPage?.totalWeight ?? seh.totalWeight)}
          </span>
          <span className="text-xs text-sky-600/70 dark:text-sky-400/70">kg</span>
        </div>
      </div>

      {seh.hasNextPage && (
        <p className="text-xs text-muted-foreground">
          Worker and product subtotals show loaded groups; the totals above cover the entire filtered period.
        </p>
      )}
      {seh.viewMode === "condensed" && (
        <div className="rounded-xl border overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <thead className="sticky top-0 z-30 bg-muted border-b-2 border-border/60">
              <tr className="text-start">
                <td className="px-3 py-2.5 w-6" />
                <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
                  No. Workers
                </th>
                <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">Worker</th>
                <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
                  Target
                </th>
                <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
                  Shortage
                </th>
                <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
                  Bales
                </th>
                <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
                  Total kg
                </th>
              </tr>
            </thead>
            <tbody>
              {seh.isLoading && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              )}
              {!seh.isLoading && seh.isError && !seh.historyPages && (
                <tr>
                  <td colSpan={7} className="px-3 py-8">
                    <ErrorState onAction={() => void seh.refetch()} actionLabel="Try again" />
                  </td>
                </tr>
              )}
              {!seh.isLoading && !(seh.isError && !seh.historyPages) && seh.workerGroups.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    No stock entry records found for the selected filters.
                  </td>
                </tr>
              )}
              {seh.workerGroups.map((workerGroup) => {
                const workerExpanded = seh.expandedKeys.has(workerGroup.workerKey);
                const targetInfo = workerGroup.workerId != null ? seh.workerTargets[workerGroup.workerId] : undefined;
                const target = targetInfo?.targetBales ?? 0;
                const workerCount = targetInfo?.workerCount ?? 0;
                const diff = (targetInfo?.producedBales ?? 0) - target;

                return [
                  <tr
                    key={workerGroup.workerKey}
                    className="border-t hover-elevate cursor-pointer bg-muted/30"
                    {...activationProps(() => seh.toggleExpand(workerGroup.workerKey), { role: null })}
                    data-testid={`row-worker-${workerGroup.workerKey}`}
                  >
                    <td className="px-3 py-2 text-muted-foreground">
                      {workerExpanded ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4 rtl:-scale-x-100" />
                      )}
                    </td>
                    <td className="px-3 py-2 text-end text-muted-foreground">
                      {targetInfo && workerCount > 0 ? (
                        workerCount
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      {workerGroup.workerName || <span className="italic text-muted-foreground">Unassigned</span>}
                    </td>
                    <td className="px-3 py-2 text-end text-muted-foreground">
                      {targetInfo ? target : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-end font-semibold">
                      {targetInfo ? (
                        <span
                          className={
                            diff >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"
                          }
                        >
                          {diff >= 0 ? `+${diff}` : diff}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-end font-semibold">{workerGroup.totalBales}</td>
                    <td className="px-3 py-2 text-end font-semibold">{formatDailyNum(workerGroup.totalWeight)}</td>
                  </tr>,
                  workerExpanded && (
                    <StockEntryHistoryWorkerEntries
                      key={workerGroup.workerKey + "-sub"}
                      workerGroup={workerGroup}
                      seh={seh}
                    />
                  ),
                ];
              })}
            </tbody>
          </MobileCardsTable>
        </div>
      )}

      {seh.viewMode === "detailed" && (
        <DetailedHistoryTable
          isLoading={seh.isLoading}
          allBales={seh.allBales}
          workers={seh.workers}
          editingDateKey={seh.editingDateKey}
          setEditingDateKey={seh.setEditingDateKey}
          formatDisplayDate={seh.formatDisplayDate}
          onUpdateDate={(baleId, stockEntryDate) => seh.updateDateMutation.mutate({ ids: [baleId], stockEntryDate })}
          onAssignWorker={(baleId, workerId) => seh.bulkAssignMutation.mutate({ baleIds: [baleId], workerId })}
        />
      )}
      {seh.hasNextPage && (
        <div ref={seh.loadMoreRef} className="flex justify-center pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void seh.fetchNextPage({ cancelRefetch: false })}
            disabled={seh.isFetching}
          >
            {seh.isFetchingNextPage ? "Loading more entries…" : "Load more entries"}
          </Button>
        </div>
      )}
    </div>
  );
}
