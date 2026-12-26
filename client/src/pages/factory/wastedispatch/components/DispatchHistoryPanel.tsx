/**
 * Filterable, infinite-scroll waste dispatch history.
 * Detailed view shows bale-level records only as they enter the viewport;
 * condensed view keeps the existing on-demand expansion and print/delete.
 */
import { formatFixed } from "@/lib/format";
import { useEffect, useRef } from "react";
import { History, Loader2, Weight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { WasteDispatchViewingAmount } from "../WasteDispatchViewingAmount";
import { DispatchHistoryItem, type WasteDispatchModel } from "./DispatchHistoryItem";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function DispatchHistoryPanel({ model }: { model: WasteDispatchModel }) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const {
    historyItems,
    historyPagination,
    historyTotals,
    historyLoading,
    historyError,
    historyFetchError,
    historyFetchingNextPage,
    historyHasNextPage,
    fetchNextHistoryPage,
    refetchHistory,
    historyPeriod,
    setHistoryPeriod,
    historyView,
    setHistoryView,
  } = model;
  const loadMoreRef = useRef<HTMLDivElement>(null);

  // The sentinel follows the outer page's scroll container (no separate history
  // scrollbar). It starts the next page only when the bottom comes into view.
  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !historyHasNextPage || historyFetchingNextPage || historyError) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          void fetchNextHistoryPage();
        }
      },
      { rootMargin: "350px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [historyItems.length, historyHasNextPage, historyFetchingNextPage, historyError, fetchNextHistoryPage]);

  const hasDateFilter = historyPeriod.preset !== "all_time";

  return (
    <Card className="overflow-hidden rounded-2xl border-border bg-white shadow-sm dark:bg-slate-900/80">
      <CardHeader className="space-y-4 border-b border-border px-4 pb-4 pt-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <DispatchHistorySection />
          <span
            className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
            data-testid="text-dispatch-history-count"
          >
            {tNode("factory-raw.dispatches", {
              count: Number(historyPagination.total),
              total: historyPagination.total,
            })}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup aria-label={t("factory-raw.historyDisplayMode")}>
            <ToggleGroupItem
              pressed={historyView === "condensed"}
              onClick={() => setHistoryView("condensed")}
              data-testid="button-history-condensed"
            >
              {t("factory-raw.condensed")}
            </ToggleGroupItem>
            <ToggleGroupItem
              pressed={historyView === "detailed"}
              onClick={() => setHistoryView("detailed")}
              data-testid="button-history-detailed"
            >
              {t("factory-raw.detailed")}
            </ToggleGroupItem>
          </ToggleGroup>
          {/* Use the exact Analytics period dropdown and two-date custom calendar. */}
          <ReportPeriodFilter
            value={historyPeriod}
            onChange={setHistoryPeriod}
            data-testid="period-filter-dispatch-history"
          />
        </div>
        <DispatchHistoryTotals historyTotals={historyTotals} />
      </CardHeader>
      <CardContent className="p-0">
        {historyLoading && !historyItems.length ? (
          <div className="flex justify-center py-8" role="status" aria-label={t("factory-raw.loadingDispatches")}>
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : !historyItems.length && !historyError ? (
          <p className="p-4 text-sm text-muted-foreground">
            {hasDateFilter ? t("factory-raw.noDispatchesInThe") : t("factory-raw.noDispatchesYet")}
          </p>
        ) : (
          <div className="divide-y divide-border">
            {historyItems.map((dispatch) => (
              <DispatchHistoryItem key={dispatch.id} model={model} dispatch={dispatch} />
            ))}
          </div>
        )}
        {historyError && (
          <div className="flex flex-wrap items-center justify-center gap-2 border-t px-4 py-3 text-xs text-destructive">
            <span>
              {historyFetchError instanceof Error ? historyFetchError.message : t("factory-raw.unableToLoadDispatch")}
            </span>
            <Button variant="outline" size="sm" onClick={() => void refetchHistory()}>
              {t("factory-raw.retry")}
            </Button>
          </div>
        )}
        {historyFetchingNextPage && (
          <div className="flex items-center justify-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("factory-raw.loadingMoreDispatches")}
          </div>
        )}
        <div ref={loadMoreRef} className="h-1" aria-hidden="true" data-testid="sentinel-history-load-more" />
        {!historyHasNextPage && !historyLoading && historyItems.length > 0 && (
          <p className="border-t px-4 py-2 text-center text-xs text-muted-foreground">
            {tNode("factory-raw.allDispatchesLoaded", { total: historyPagination.total })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function DispatchHistorySection() {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <CardTitle className="flex items-center gap-2 text-base font-bold tracking-tight sm:text-lg">
      {tNode("factory-raw.dispatchHistory", {
        span: (
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-warning-soft text-warning-soft-foreground">
            <History className="h-5 w-5" />
          </span>
        ),
      })}
    </CardTitle>
  );
}

function DispatchHistoryTotals({ historyTotals }: Pick<WasteDispatchModel, "historyTotals">) {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div
      className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-slate-50/80 p-3 dark:bg-slate-950/40 sm:grid-cols-3 sm:p-4"
      data-testid="bar-history-totals"
    >
      <div className="flex flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">{t("factory-raw.totalQtyBales")}</span>
        <span className="text-base font-semibold tabular-nums" data-testid="text-history-total-bales">
          {historyTotals.bales.toLocaleString("en-US")}
        </span>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Weight className="h-3 w-3" /> {t("factory-raw.totalKg2")}
        </span>
        <span className="text-base font-semibold tabular-nums" data-testid="text-history-total-kg">
          {tNode("factory-raw.kg19", { weightKg: formatFixed(historyTotals.weightKg, 1) })}
        </span>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">{t("factory-raw.totalAmountWrittenOff")}</span>
        <span className="text-base font-semibold tabular-nums" data-testid="text-history-total-amount">
          <WasteDispatchViewingAmount value={historyTotals.amount} />
        </span>
      </div>
    </div>
  );
}
