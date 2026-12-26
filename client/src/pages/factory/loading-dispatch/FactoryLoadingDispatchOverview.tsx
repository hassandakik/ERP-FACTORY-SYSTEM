import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ClipboardCheck, Package, ScanLine, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import FactoryDispatchOrderDashboard from "./FactoryDispatchOrderDashboard";
import { json, type Overview, type ReleaseGate } from "./FactoryDispatchOrderDashboardTypes";
import { printNumber, tripPath } from "./FactoryLoadingDispatchTripEditor";
import { FactoryLoadingDispatchOverviewTabs, type Tab, type State } from "./FactoryLoadingDispatchOverviewTabs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

const ALL_TABS = ["trips", "charges", "invoice"] as const;
const TRIP_TABS = ["trips"] as const;

export default function FactoryLoadingDispatchOverview({ state }: { state: State }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const {
    authReady,
    canCreate,
    canViewFinancialDashboard,
    companyId,
    completion,
    filter,
    formatDisplayDateTime,
    loadedQty,
    loadedWeight,
    navigate,
    openTrips,
    orderId,
    remainingQty,
    setCreateOpen,
    setFilter,
    trips,
    tripsQuery,
    verifiedQty,
    verifiedWeight,
    visibleTrips,
  } = state;
  const [tab, setTab] = useHubQueryState<Tab>({
    key: "tab",
    allowedValues: canViewFinancialDashboard ? ALL_TABS : TRIP_TABS,
    knownValues: ALL_TABS,
    defaultValue: "trips",
    enabled: authReady && Boolean(companyId),
  });
  const activeTab: Tab = canViewFinancialDashboard ? tab : "trips";
  const overviewBase = "/api/factory/customer-orders/" + orderId + "/loading-dispatches";
  const finance = useQuery<Overview>({
    queryKey: companyQueryKey(overviewBase + "/order-overview", companyId),
    queryFn: () => json<Overview>(overviewBase + "/order-overview"),
    enabled: canViewFinancialDashboard && activeTab !== "trips" && Boolean(companyId),
    refetchInterval: activeTab === "trips" ? false : 20000,
  });
  const readiness = useQuery<ReleaseGate>({
    queryKey: companyQueryKey(overviewBase + "/release-readiness", companyId),
    queryFn: () => json<ReleaseGate>(overviewBase + "/release-readiness"),
    enabled: canViewFinancialDashboard && activeTab === "invoice" && Boolean(companyId),
  });
  const compare = () => navigate(tripPath(orderId) + "/compare");
  const physicalReport = () => navigate(tripPath(orderId) + "/report");
  const financialProblem =
    readiness.isError ||
    (readiness.data &&
      (!readiness.data.invoice.ready ||
        !readiness.data.reconciliation.ready ||
        readiness.data.integrity?.passed === false));

  const metrics = [
    { label: t("factory-loading.loadingBales"), count: loadedQty, icon: Package },
    { label: t("factory-loading.scannedOnTrips"), count: verifiedQty, icon: ScanLine },
    { label: t("factory-loading.notYetScanned"), count: remainingQty, icon: ClipboardCheck },
    { label: t("factory-loading.openDispatches"), count: openTrips, icon: Truck },
  ] as const;

  return (
    <div className="space-y-4" data-testid="dispatch-simplified-overview">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(({ label, count, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm"
          >
            <span className="rounded-xl bg-blue-500/10 p-2.5 text-blue-600 dark:text-blue-300">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{label}</p>
              <strong className="font-mono text-2xl font-semibold">{printNumber(count)}</strong>
            </div>
          </div>
        ))}
      </div>

      <FactoryLoadingDispatchOverviewTabs
        activeTab={activeTab}
        setTab={setTab}
        trips={trips}
        canViewFinancialDashboard={canViewFinancialDashboard}
        canCreate={canCreate}
        filter={filter}
        formatDisplayDateTime={formatDisplayDateTime}
        navigate={navigate}
        openTrips={openTrips}
        orderId={orderId}
        setCreateOpen={setCreateOpen}
        setFilter={setFilter}
        tripsQuery={tripsQuery}
        visibleTrips={visibleTrips}
        finance={finance}
        financialProblem={financialProblem}
        compare={compare}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex min-w-[200px] flex-1 items-center gap-3">
          <span className="rounded-full bg-success-soft p-2 text-success-soft-foreground">
            <CheckCircle2 className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{t("factory-loading.overallScanProgress")}</p>
              <span className="font-mono text-sm font-semibold">{completion}%</span>
            </div>
            <OverallScanProgressSection completion={completion} />
            <p className="mt-1 text-xs text-muted-foreground">
              {tNode("factory-loading.scannedLoadingBalesKg", {
                printNumber: printNumber(verifiedQty),
                printNumber2: printNumber(loadedQty),
                printNumber3: printNumber(verifiedWeight, 2),
                printNumber4: printNumber(loadedWeight, 2),
              })}
            </p>
          </div>
        </div>
        <Button onClick={compare} variant="outline" data-testid="dispatch-review-verification">
          <ClipboardCheck className="me-2 h-4 w-4" /> {t("factory-loading.reviewFinalComparison")}
        </Button>
      </div>

      {canViewFinancialDashboard && (
        <div className="rounded-xl border border-border bg-card">
          <button
            type="button"
            onClick={() => setAdvancedOpen(!advancedOpen)}
            aria-expanded={advancedOpen}
            data-testid="dispatch-toggle-advanced"
            className="flex w-full items-center justify-between gap-2 p-4 text-start text-sm font-medium hover:bg-muted/30"
          >
            <span>{t("factory-loading.advancedReportsPoExports")}</span>
            <ChevronDown className={"h-4 w-4 transition-transform " + (advancedOpen ? "rotate-180" : "")} />
          </button>
          {advancedOpen && (
            <div className="border-t border-border p-3">
              <ErrorBoundary resetKey={"factory-dispatch-overview-" + orderId}>
                <FactoryDispatchOrderDashboard
                  orderId={orderId}
                  companyId={companyId}
                  onOpenTrip={(id) => navigate(tripPath(orderId, id))}
                  onCompareAll={compare}
                  onPhysicalReport={physicalReport}
                />
              </ErrorBoundary>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function OverallScanProgressSection({ completion }: { completion: number }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div
      className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-label={t("factory-loading.overallScanProgress")}
      aria-valuenow={completion}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: completion + "%" }} />
    </div>
  );
}
