import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { lazy, Suspense } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { History, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

import { RawStockHistoryPanel } from "./rawstockrecalculate/RawStockHistoryPanel";
import { RawStockOperationsPanel } from "./rawstockrecalculate/RawStockOperationsPanel";
import { RawStockPartialFixPanel } from "./rawstockrecalculate/RawStockPartialFixPanel";
import { RawStockReplayPanel } from "./rawstockrecalculate/RawStockReplayPanel";
import { BatchDetail } from "./rawstockrecalculate/utils";
import { getRawStockErrorMessage, useRawStockRecalculate } from "./useRawStockRecalculate";
import { ErrorState } from "@/components/ui/page-state";
import { queryClient } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog, factoryRawText } from "@/i18n/catalog/factory-raw";

const HistoricalReplaySafetyPanel = lazy(() =>
  import("@/components/HistoricalReplaySafetyPanel").then((module) => ({
    default: module.HistoricalReplaySafetyPanel,
  }))
);
const HistoricalReplayNetEffectPanel = lazy(() =>
  import("@/components/HistoricalReplayNetEffectPanel").then((module) => ({
    default: module.HistoricalReplayNetEffectPanel,
  }))
);

function HistoricalReplayPanels() {
  return (
    <ErrorBoundary resetKey="historical-replay-preview">
      <Suspense fallback={null}>
        <HistoricalReplaySafetyPanel />
        <HistoricalReplayNetEffectPanel />
      </Suspense>
    </ErrorBoundary>
  );
}

const tabs = [
  {
    id: "recalc" as const,
    get label() {
      return factoryRawText("factory-raw.containerCostRecalc");
    },
  },
  {
    id: "sources" as const,
    get label() {
      return factoryRawText("factory-raw.sourceCostMismatches");
    },
  },
  {
    id: "audit" as const,
    get label() {
      return factoryRawText("factory-raw.fullAudit");
    },
  },
  {
    id: "history" as const,
    get label() {
      return factoryRawText("factory-raw.historyRates");
    },
  },
  {
    id: "replay" as const,
    get label() {
      return factoryRawText("factory-raw.historicalReplay");
    },
  },
  {
    id: "partialfix" as const,
    get label() {
      return factoryRawText("factory-raw.partialOffloadFix");
    },
  },
];

function RecalculateScopeOptions({ rawStock }: { rawStock: ReturnType<typeof useRawStockRecalculate> }) {
  const { t: mt } = useModuleTranslation(factoryRawCatalog);
  const {
    includeCompletedBatches,
    setIncludeCompletedBatches,
    includeHistoricalContainers,
    setIncludeHistoricalContainers,
  } = rawStock;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
        <Checkbox
          checked={includeCompletedBatches}
          onCheckedChange={(v) => setIncludeCompletedBatches(v === true)}
          data-testid="checkbox-include-completed-batches"
        />
        {mt("factory-raw.alsoRewriteCompletedMix")}
      </label>
      <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
        <Checkbox
          checked={includeHistoricalContainers}
          onCheckedChange={(v) => setIncludeHistoricalContainers(v === true)}
          data-testid="checkbox-include-historical"
        />
        <History className="h-3 w-3" />
        {mt("factory-raw.includeClosedCompletedContaine")}
      </label>
    </div>
  );
}

export default function RawStockRecalculate() {
  const { t: mt } = useModuleTranslation(factoryRawCatalog);
  const rawStock = useRawStockRecalculate();
  const {
    AdminDialog,
    detailBatchId,
    setDetailBatchId,
    activeTab,
    setActiveTab,
    refetch,
    sourceMismatches,
    refetchSources,
    fullAudit,
    refetchAudit,
    recomputeDryRunMutation,
    handleRecomputeSupplierRates,
    partialOffloadScan,
    tabError,
  } = rawStock;

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <PageHeader
        title={mt("factory-raw.recalculateRawMaterialCost")}
        backTarget="/factory/raw-stock"
        subtitle={<>{mt("factory-raw.recomputesEachContainerS")}</>}
      >
        <Button
          variant="outline"
          size="sm"
          disabled={recomputeDryRunMutation.isPending}
          onClick={handleRecomputeSupplierRates}
          title={mt("factory-raw.recomputeAllSupplierLocked")}
          className="gap-2"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {mt("factory-raw.recomputeSupplierRates")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void refetch();
            void refetchAudit();
            void refetchSources();
          }}
          className="gap-2"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {mt("factory-raw.refresh")}
        </Button>
      </PageHeader>
      <RecalculateScopeOptions rawStock={rawStock} />
      <HistoricalReplayPanels />

      <TabsList className="w-max max-w-full" aria-label={mt("factory-raw.rawStockRecalculation")}>
        {tabs.map((t) => (
          <PillTabButton key={t.id} selected={activeTab === t.id} onClick={() => setActiveTab(t.id)}>
            {t.label}
            {t.id === "sources" && (sourceMismatches?.length ?? 0) > 0 && (
              <span className="ms-1 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[11px] text-destructive">
                {sourceMismatches?.length}
              </span>
            )}
            {t.id === "audit" && (fullAudit?.summary.safeRepairsAvailable ?? 0) > 0 && (
              <span className="ms-1 rounded-full bg-warning/10 px-1.5 py-0.5 text-[11px] text-warning">
                {fullAudit?.summary.safeRepairsAvailable}
              </span>
            )}
            {t.id === "partialfix" && (partialOffloadScan?.affected.length ?? 0) > 0 && (
              <span className="ms-1 rounded-full bg-info/10 px-1.5 py-0.5 text-[11px] text-info">
                {partialOffloadScan?.affected.length}
              </span>
            )}
          </PillTabButton>
        ))}
      </TabsList>

      {rawStock.includeCompletedBatches && (
        <div className="text-xs text-warning-soft-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
          {mt("factory-raw.thisWillRewriteThe")}
        </div>
      )}
      {rawStock.includeHistoricalContainers && (
        <div className="text-xs text-warning-soft-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
          {mt("factory-raw.closedCompletedContainersWill")}
        </div>
      )}

      {tabError && (
        <ErrorState
          description={getRawStockErrorMessage(tabError)}
          actionLabel={mt("factory-raw.tryAgain")}
          onAction={() =>
            void queryClient.refetchQueries({ type: "active", predicate: (query) => query.state.status === "error" })
          }
        />
      )}
      {/* A tab that could not load must not claim it found nothing. */}
      {(!tabError || activeTab === "recalc") && <RawStockOperationsPanel rawStock={rawStock} />}
      {!tabError && <RawStockHistoryPanel rawStock={rawStock} />}
      <RawStockReplayPanel rawStock={rawStock} />
      {!tabError && <RawStockPartialFixPanel rawStock={rawStock} />}

      {/* Batch detail dialog */}
      <BatchDetailDialog detailBatchId={detailBatchId} setDetailBatchId={setDetailBatchId} />

      {AdminDialog}
    </div>
  );
}

function BatchDetailDialog({
  detailBatchId,
  setDetailBatchId,
}: {
  detailBatchId: number | null;
  setDetailBatchId: (id: number | null) => void;
}) {
  const { t: mt } = useModuleTranslation(factoryRawCatalog);
  return (
    <Dialog open={detailBatchId !== null} onOpenChange={(open) => !open && setDetailBatchId(null)}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
        <DialogHeader className="sr-only">
          <DialogTitle>{mt("factory-raw.mixBatchDetail")}</DialogTitle>
          <DialogDescription>{mt("factory-raw.sourcesBalesAndCost")}</DialogDescription>
        </DialogHeader>
        {detailBatchId !== null && (
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <BatchDetail batchId={detailBatchId} onBack={() => setDetailBatchId(null)} />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  );
}
