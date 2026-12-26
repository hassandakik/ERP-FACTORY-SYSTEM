import type { DispatchTrip } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import { useState } from "react";
import { ChevronDown, ClipboardCheck, Edit3, Package, ScanLine, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { queryClient } from "@/lib/queryClient";
import FactoryLoadingDispatchFinance from "./FactoryLoadingDispatchFinance";
import FactoryLoadingDispatchPostingPanel from "./FactoryLoadingDispatchPostingPanel";
import { fromTrip, numberValue, printNumber, TripStatusBadge, tripPath } from "./FactoryLoadingDispatchTripEditor";
import { useFactoryLoadingDispatchState } from "./useFactoryLoadingDispatchState";
import { FactoryLoadingDispatchTripSummary } from "./FactoryLoadingDispatchTripSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

type State = ReturnType<typeof useFactoryLoadingDispatchState>;

export default function FactoryLoadingDispatchDetail({ state }: { state: State }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const {
    canDeleteDispatch,
    canEdit,
    canViewFinancialDashboard,
    companyId,
    completion,
    dispatchId,
    formatDisplayDateTime,
    listUrl,
    loadedQty,
    loadedWeight,
    navigate,
    orderId,
    refresh,
    remainingQty,
    selectedTrip,
    selectedUrl,
    setDeleteOpen,
    setEditOpen,
    setEditTrip,
    trips,
    tripsQuery,
    user,
    verifiedQty,
    verifiedWeight,
  } = state;

  if (!selectedTrip || dispatchId === null) return null;

  const tripInList = trips.find((trip) => Number(trip.id) === dispatchId);
  const scanned = numberValue(selectedTrip.scannedBales ?? tripInList?.scannedBales);
  const weight = numberValue(selectedTrip.scannedWeightKg ?? tripInList?.scannedWeightKg);
  const role = user?.currentRole ?? user?.role ?? "";
  const onChanged = () => {
    void queryClient.invalidateQueries({ queryKey: companyQueryKey(listUrl, companyId) });
    if (selectedUrl) {
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(selectedUrl, companyId) });
    }
  };
  const onRefresh = () => {
    void refresh();
    if (selectedUrl) {
      void queryClient.invalidateQueries({ queryKey: companyQueryKey(selectedUrl + "/scans", companyId) });
    }
  };
  const compare = () => navigate(tripPath(orderId) + "/compare");

  const metrics = [
    { label: t("factory-loading.loadedBales"), value: printNumber(loadedQty), icon: Package },
    { label: t("factory-loading.scannedOnTrip"), value: printNumber(scanned), icon: ScanLine },
    { label: t("factory-loading.remainingOnLoading"), value: printNumber(remainingQty), icon: ClipboardCheck },
  ] as const;

  const renderFactoryLoadingDispatchPostingPanel = () => (
    <div className="space-y-4 border-t border-border p-4">
      {(canEdit || canDeleteDispatch) && selectedTrip.status === "OPEN" && (
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditTrip(fromTrip(selectedTrip));
                setEditOpen(true);
              }}
              data-testid="button-edit-dispatch"
            >
              <Edit3 className="me-1.5 h-4 w-4" /> {t("factory-loading.editDetails")}
            </Button>
          )}
          {canDeleteDispatch && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                setDeleteOpen(true);
              }}
              data-testid="button-delete-dispatch"
            >
              <Trash2 className="me-1.5 h-4 w-4" /> {t("factory-loading.deleteDispatch")}
            </Button>
          )}
        </div>
      )}
      {canViewFinancialDashboard && (
        <div className="grid gap-4 lg:grid-cols-2">
          <ErrorBoundary resetKey={"dispatch-finance-" + dispatchId}>
            <FactoryLoadingDispatchFinance
              key={dispatchId}
              orderId={orderId}
              dispatchId={dispatchId}
              companyId={companyId}
              status={selectedTrip.status}
              role={role}
            />
          </ErrorBoundary>
          <ErrorBoundary resetKey={"dispatch-posting-" + dispatchId}>
            <FactoryLoadingDispatchPostingPanel
              key={dispatchId}
              orderId={orderId}
              dispatchId={dispatchId}
              companyId={companyId}
              status={selectedTrip.status}
              role={role}
            />
          </ErrorBoundary>
        </div>
      )}
    </div>
  );
  return (
    <div className="space-y-4" data-testid="dispatch-simplified-trip-detail">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4"
          >
            <span className="rounded-lg bg-blue-500/10 p-2 text-blue-600 dark:text-blue-300">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{label}</p>
              <strong className="font-mono text-xl sm:text-2xl">{value}</strong>
            </div>
          </div>
        ))}
        <TripStatusSection selectedTrip={selectedTrip} />
      </div>

      <Card className="border-border bg-card shadow-sm">
        <CardContent className="space-y-2 p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("factory-loading.overallScanProgress")}</p>
            <span className="font-mono text-sm font-semibold">{completion}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={t("factory-loading.overallLoadingScanProgress")}
            aria-valuenow={completion}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: completion + "%" }} />
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {tNode("factory-loading.loadingBalesScannedAcross", {
                printNumber: printNumber(verifiedQty),
                printNumber2: printNumber(loadedQty),
              })}
            </span>
            <span>
              {tNode("factory-loading.kg", {
                printNumber: printNumber(verifiedWeight, 2),
                printNumber2: printNumber(loadedWeight, 2),
              })}
            </span>
          </div>
        </CardContent>
      </Card>

      <FactoryLoadingDispatchTripSummary
        selectedTrip={selectedTrip}
        formatDisplayDateTime={formatDisplayDateTime}
        tripsQuery={tripsQuery}
        dispatchId={dispatchId}
        orderId={orderId}
        companyId={companyId}
        role={role}
        onChanged={onChanged}
        compare={compare}
        onRefresh={onRefresh}
        scanned={scanned}
        weight={weight}
      />
      {(canEdit || canViewFinancialDashboard || canDeleteDispatch) && (
        <div
          className="overflow-hidden rounded-xl border border-border bg-card"
          data-testid="dispatch-advanced-trip-controls"
        >
          <button
            type="button"
            onClick={() => setAdvancedOpen(!advancedOpen)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start text-sm font-medium hover:bg-muted/30"
            aria-expanded={advancedOpen}
            data-testid="dispatch-toggle-trip-options"
          >
            <span>{t("factory-loading.tripFinancesMoreOptions")}</span>
            <ChevronDown className={"h-4 w-4 transition-transform " + (advancedOpen ? "rotate-180" : "")} />
          </button>
          {advancedOpen && renderFactoryLoadingDispatchPostingPanel()}
        </div>
      )}
    </div>
  );
}

function TripStatusSection({ selectedTrip }: { selectedTrip: DispatchTrip }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4">
      <span className="rounded-lg bg-blue-500/10 p-2 text-blue-600 dark:text-blue-300">
        <Truck className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{t("factory-loading.tripStatus")}</p>
        <TripStatusBadge status={selectedTrip.status} />
      </div>
    </div>
  );
}
