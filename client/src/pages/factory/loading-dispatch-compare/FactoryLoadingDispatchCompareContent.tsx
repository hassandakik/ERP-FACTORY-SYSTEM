// Extracted from ./FactoryLoadingDispatchCompare.tsx
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  Package,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { TabsList, PillTabButton } from "@/components/ui/tabs";
import { printNumber, tripLabel, comparePath, Metric, Findings } from "./FactoryLoadingDispatchCompareParts";
import { FactoryLoadingDispatchCompareCardSection } from "./FactoryLoadingDispatchCompareCardSection";
import {
  FactoryLoadingDispatchCompareCardSection2,
  FactoryLoadingDispatchComparePageHeaderSection,
  FactoryLoadingDispatchComparePendingLoadingFinalReconciliation,
} from "./FactoryLoadingDispatchComparePendingLoadingFinalReconciliation";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import type { UseQueryResult } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import type { Comparison } from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePartsTypes";
import type { useFactoryLoadingDispatchCompareState2 } from "./FactoryLoadingDispatchCompareCardSection";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Filter } from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePartsTypes";
import type { Summary } from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePartsTypes";
import type { DispatchOrderReconciliation } from "@/pages/factory/loading-dispatch-compare/FactoryDispatchOrderFinancialReview";
import type { BaleFinding } from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePartsTypes";
import type { ArticleComparison } from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePartsTypes";
import { buildSelectedId } from "./selectedDispatch";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

export function FactoryLoadingDispatchCompareContent({
  comparison,
  navigate,
  orderId,
  result,
  selectedId,
  setFilter,
  setSearch,
  s,
  financialReconciliation,
  companyId,
  isSupervisor,
  refreshAllReconciliation,
  allTripsEnded,
  canReconcile,
  missingFromLoading,
  removing,
  selectAllMissing,
  selectedCurrent,
  setRemoveOpen,
  setSelectedMissing,
  filter,
  rows,
  search,
  setVisibleCount,
  visibleCount,
}: {
  comparison: UseQueryResult<Comparison, Error>;
  navigate: ReturnType<typeof useFactoryLoadingDispatchCompareState2>["navigate"];
  orderId: number;
  result: Comparison | undefined;
  selectedId: string | undefined;
  setFilter: Dispatch<SetStateAction<Filter>>;
  setSearch: Dispatch<SetStateAction<string>>;
  s: Summary | undefined;
  financialReconciliation: UseQueryResult<DispatchOrderReconciliation, Error>;
  companyId: number | null | undefined;
  isSupervisor: boolean;
  refreshAllReconciliation: () => void;
  allTripsEnded: boolean;
  canReconcile: boolean;
  missingFromLoading: BaleFinding[];
  removing: boolean;
  selectAllMissing: () => void;
  selectedCurrent: number[];
  setRemoveOpen: Dispatch<SetStateAction<boolean>>;
  setSelectedMissing: Dispatch<SetStateAction<number[]>>;
  filter: Filter;
  rows: ArticleComparison[];
  search: string;
  setVisibleCount: Dispatch<SetStateAction<number>>;
  visibleCount: number;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const { selectedCompany } = useCompany();
  const renderMetric = createRenderMetric({ t, s });
  return (
    <div className="mx-auto max-w-[1480px] space-y-4">
      <FactoryLoadingDispatchComparePageHeaderSection
        comparison={comparison}
        navigate={navigate}
        orderId={orderId}
        result={result}
        selectedId={selectedId}
      />

      {comparison.isError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive-soft-border bg-destructive-soft p-4 text-sm text-destructive-soft-foreground">
          <span>
            {comparison.error instanceof Error ? comparison.error.message : t("factory-loading.unableToLoadComparison")}
          </span>
          <Button size="sm" variant="outline" onClick={() => void comparison.refetch()}>
            {t("factory-loading.retry")}
          </Button>
        </div>
      )}
      {comparison.isPending && (
        <LoadingState title={t("factory-loading.comparingPendingLoadingWith")} className="rounded-xl" />
      )}

      {result && (
        <>
          <div className="overflow-x-auto pb-1">
            <TabsList className="w-max" aria-label={t("factory-loading.compareAllTrucksOr")}>
              <PillTabButton
                selected={selectedId === undefined}
                onClick={() => {
                  setFilter("all");
                  setSearch("");
                  navigate(comparePath(orderId));
                }}
              >
                {t("factory-loading.allTrips")}
              </PillTabButton>
              {result.trips.map((trip) => (
                <PillTabButton
                  key={trip.id}
                  selected={selectedId === String(trip.id)}
                  onClick={() => {
                    setFilter("all");
                    setSearch("");
                    navigate(comparePath(orderId, String(trip.id)));
                  }}
                >
                  #{String(trip.dispatchNumber).padStart(3, "0")} · {trip.scannedBales}
                </PillTabButton>
              ))}
            </TabsList>
          </div>

          {!selectedId ? (
            <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-sky-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{t("factory-loading.pendingLoadingIsThe")}</p>
            </div>
          ) : !result.hasTripPlan ? (
            <div className="flex items-start gap-2 rounded-xl border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                {tNode("factory-loading.noTargetsAreSet", { strong: <strong>{t("factory-loading.allTrips")}</strong> })}
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-sky-200">
              <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{t("factory-loading.thisTripShowsIts")}</p>
            </div>
          )}
          {renderMetric()}

          {buildSelectedId({
            selectedId,
            financialReconciliation,
            orderId,
            companyId,
            isSupervisor,
            refreshAllReconciliation,
          })}

          {!selectedId && (
            <FactoryLoadingDispatchComparePendingLoadingFinalReconciliation
              allTripsEnded={allTripsEnded}
              canReconcile={canReconcile}
              missingFromLoading={missingFromLoading}
              removing={removing}
              selectAllMissing={selectAllMissing}
              selectedCurrent={selectedCurrent}
              setRemoveOpen={setRemoveOpen}
              setSelectedMissing={setSelectedMissing}
            />
          )}

          <FactoryLoadingDispatchCompareCardSection2 s={s} selectedId={selectedId} />

          <FactoryLoadingDispatchCompareCardSection
            filterScope={JSON.stringify([companyId, selectedCompany?.role, orderId, selectedId])}
            canFilter={!comparison.isError && !comparison.isPlaceholderData}
            filter={filter}
            rows={rows}
            search={search}
            setFilter={setFilter}
            setSearch={setSearch}
            setVisibleCount={setVisibleCount}
            visibleCount={visibleCount}
          />

          <div className="grid gap-4 xl:grid-cols-2">
            {selectedId && (
              <Findings
                key={"missing-" + selectedId}
                title={t("factory-loading.missingBaleReferences")}
                subtitle={t("factory-loading.useAllTripsTo")}
                items={result.missingBales}
                kind="missing"
                filterScope={JSON.stringify([companyId, selectedCompany?.role, orderId, selectedId])}
                canFilter={!comparison.isError && !comparison.isPlaceholderData}
                orderId={orderId}
              />
            )}
            <Findings
              key={"unexpected-" + selectedId}
              title={t("factory-loading.unexpectedScannedReferences")}
              subtitle={t("factory-loading.scannedBalesThatAre")}
              items={result.unexpectedBales}
              kind="unexpected"
              filterScope={JSON.stringify([companyId, selectedCompany?.role, orderId, selectedId])}
              canFilter={!comparison.isError && !comparison.isPlaceholderData}
              orderId={orderId}
            />

            {result.duplicateBales.length > 0 && (
              <Findings
                title={t("factory-loading.duplicateActiveScanAnomalies")}
                subtitle={t("factory-loading.unexpectedDuplicateRecordsDesp")}
                items={result.duplicateBales}
                kind="duplicate"
                filterScope={JSON.stringify([companyId, selectedCompany?.role, orderId, selectedId])}
                canFilter={!comparison.isError && !comparison.isPlaceholderData}
                orderId={orderId}
              />
            )}
          </div>

          <Card className="border-border dark:border-blue-500/20 dark:bg-[hsl(var(--factory-hue)_53%_13%)]">
            <CardContent className="space-y-3 p-4">
              <h3 className="text-sm font-bold">{t("factory-loading.allTruckTrips2")}</h3>
              {result.trips.length === 0 ? (
                <EmptyState title={t("factory-loading.noDispatchRecordsCreated")} className="min-h-0 py-6" />
              ) : (
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {result.trips.map((trip) => (
                    <button
                      key={trip.id}
                      type="button"
                      onClick={() => navigate(comparePath(orderId, String(trip.id)))}
                      className="flex items-center justify-between gap-2 rounded-xl border p-3 text-start transition-colors hover:border-blue-400 hover:bg-blue-50/60 dark:border-slate-700 dark:hover:bg-blue-500/10"
                      data-testid={"compare-trip-" + trip.id}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Truck className="h-4 w-4 shrink-0 text-blue-500" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{tripLabel(trip.dispatchNumber)}</span>
                          <span className="block truncate text-xs text-muted-foreground">{trip.status}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 font-mono text-xs">
                        {trip.scannedBales} <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center gap-2 border-t pt-4 text-xs text-muted-foreground dark:border-slate-700">
            <ShieldCheck className="h-4 w-4" />
            {t("factory-loading.scansAreVerificationOnly")}
          </div>
        </>
      )}
    </div>
  );
}

function createRenderMetric({ t, s }: { t: typeof factoryLoadingText; s: Summary | undefined }) {
  return () => (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-5 [&>*:last-child:nth-child(odd)]:col-span-2 xl:[&>*:last-child:nth-child(odd)]:col-span-1">
      <Metric label={t("factory-loading.pendingLoading")} value={printNumber(s?.loadedBales ?? null)} icon={Package} />
      <Metric label={t("factory-loading.verified")} value={printNumber(s?.verifiedBales ?? null)} icon={Truck} />
      <Metric
        label={t("factory-loading.matched")}
        value={printNumber(s?.matchedBales ?? null)}
        icon={CheckCircle2}
        emphasis="good"
      />
      <Metric
        label={t("factory-loading.missing")}
        value={printNumber(s?.missingBales ?? null)}
        icon={FileSearch}
        emphasis="warning"
      />
      <Metric
        label={t("factory-loading.unexpectedRefs")}
        value={printNumber(s?.unexpectedBales ?? null)}
        icon={AlertTriangle}
        emphasis="warning"
      />
    </div>
  );
}
