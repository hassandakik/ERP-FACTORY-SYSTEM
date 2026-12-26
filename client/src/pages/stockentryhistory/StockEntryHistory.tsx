import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { AlignJustify, ChevronDown, ChevronRight, History, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/page-state";

import type { StockEntryHistoryProps } from "./types";
import { DetailedHistoryTable } from "./DetailedHistoryTable";
import { HistoryFilters } from "./HistoryFilters";
import { formatDailyNum } from "./utils";
import { StockEntryHistorySummary } from "./StockEntryHistorySummary";
import { useStockEntryHistoryModel } from "./StockEntryHistoryModel";
import { StockEntryHistoryWorkerEntries } from "./StockEntryHistoryWorkerEntries";
import { activationProps } from "@/lib/keyboardActivation";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";

export default function StockEntryHistory({ onActiveDateChange }: StockEntryHistoryProps = {}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const seh = useStockEntryHistoryModel({ onActiveDateChange });

  const failed = loadFailure(seh);
  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center h-8 w-8 rounded-xl bg-blue-500/30 border border-sky-500/25 shrink-0">
            <History className="h-4 w-4 text-sky-500" />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">{t("stock-items.stockEntryHistory")}</h2>
            <p className="text-xs text-muted-foreground leading-tight">{t("stock-items.browseRecordedBaleEntries")}</p>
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
            <AlignJustify className="w-3 h-3 me-1" /> {t("stock-items.condensed")}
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
            <List className="w-3 h-3 me-1" /> {t("stock-items.detailed")}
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
      {!seh.dateRangeValid && <p className="text-xs text-destructive">{t("stock-items.chooseAValidFrom")}</p>}

      <StockEntryHistorySummary seh={seh} />

      {seh.hasNextPage && <p className="text-xs text-muted-foreground">{t("stock-items.workerAndProductSubtotals")}</p>}
      {seh.viewMode === "condensed" && (
        <div className="rounded-xl border overflow-x-auto">
          <MobileCardsTable className="w-full text-sm">
            <CondensedHistoryTableHead />
            <tbody>
              <HistoryStateRow seh={seh} failed={failed} />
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
                      {workerGroup.workerName || (
                        <span className="italic text-muted-foreground">{t("stock-items.unassigned")}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-end text-muted-foreground">
                      {targetInfo ? target : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-end font-semibold">
                      {targetInfo ? (
                        <span
                          className={diff >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}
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
          failed={failed}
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
            {seh.isFetchingNextPage ? t("stock-items.loadingMoreEntries") : t("stock-items.loadMoreEntries")}
          </Button>
        </div>
      )}
    </div>
  );
}

function CondensedHistoryTableHead() {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted border-b-2 border-border/60">
      <tr className="text-start">
        <td className="px-3 py-2.5 w-6" />
        <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
          {t("stock-items.noWorkers")}
        </th>
        <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground tracking-wide">{uiLabel("worker")}</th>
        <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
          {t("stock-items.target")}
        </th>
        <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
          {t("stock-items.shortage")}
        </th>
        <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
          {uiLabel("bales")}
        </th>
        <th className="px-3 py-2.5 text-end text-xs font-semibold text-muted-foreground tracking-wide">
          {t("stock-items.totalKg")}
        </th>
      </tr>
    </thead>
  );
}

type HistoryModel = ReturnType<typeof useStockEntryHistoryModel>;

/** Shown instead of the entries when none could be loaded; a failed later page keeps what is on screen. */
function loadFailure(seh: HistoryModel) {
  if (!seh.isError || seh.historyPages) return null;
  return <ErrorState onAction={() => void seh.refetch()} actionLabel={stockItemsText("stock-items.tryAgain")} />;
}

/** The table's one row while loading, after a failure, or when nothing matches. */
function HistoryStateRow({ seh, failed }: { seh: HistoryModel; failed: React.ReactNode }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  if (!seh.isLoading && !failed && seh.workerGroups.length > 0) return null;
  return (
    <tr>
      <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
        {seh.isLoading ? t("stock-items.loading") : (failed ?? t("stock-items.noStockEntryRecords"))}
      </td>
    </tr>
  );
}
