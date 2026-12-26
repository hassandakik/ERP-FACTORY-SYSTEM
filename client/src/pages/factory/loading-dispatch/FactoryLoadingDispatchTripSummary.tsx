// Extracted from ./FactoryLoadingDispatchDetail.tsx
import { ArrowRight, Package, RefreshCw, Weight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import FactoryLoadingDispatchScanner from "./FactoryLoadingDispatchScanner";
import FactoryLoadingDispatchLifecycle from "./FactoryLoadingDispatchLifecycle";
import { printNumber, TripStatusBadge } from "./FactoryLoadingDispatchTripEditor";
import type { DispatchTrip } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import type { UseQueryResult } from "@tanstack/react-query";
import type { DispatchList } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export function FactoryLoadingDispatchTripSummary({
  selectedTrip,
  formatDisplayDateTime,
  tripsQuery,
  dispatchId,
  orderId,
  companyId,
  role,
  onChanged,
  compare,
  onRefresh,
  scanned,
  weight,
}: {
  selectedTrip: DispatchTrip;
  formatDisplayDateTime: (date: Date | string) => string;
  tripsQuery: UseQueryResult<DispatchList, Error>;
  dispatchId: number;
  orderId: number;
  companyId: number | null | undefined;
  role: string;
  onChanged: () => void;
  compare: () => void;
  onRefresh: () => void;
  scanned: number;
  weight: number;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_310px]">
      <Card className="min-w-0 overflow-hidden border-border bg-card shadow-sm">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <DispatchSection selectedTrip={selectedTrip} formatDisplayDateTime={formatDisplayDateTime} />
          </div>
          <div className="grid gap-3 border-b border-border pb-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-loading.tripNumber2")}</p>
              <p className="mt-1 font-semibold">{selectedTrip.dispatchNumber}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-loading.container2")}</p>
              <p className="mt-1 break-words font-semibold">
                {selectedTrip.containerNumberSnapshot ||
                  tripsQuery.data?.containerNumber ||
                  t("factory-loading.notAssigned")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t("factory-loading.createdBy2")}</p>
              <p className="mt-1 font-semibold">{selectedTrip.createdByUsername || t("factory-loading.unknown")}</p>
            </div>
          </div>
          {selectedTrip.notes && (
            <p className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">{selectedTrip.notes}</p>
          )}
          <FactoryLoadingDispatchScanner
            key={dispatchId}
            orderId={orderId}
            dispatchId={dispatchId}
            companyId={companyId}
            status={selectedTrip.status}
            role={role}
            onChanged={onChanged}
            embedded
          />
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card className="border-border bg-card shadow-sm">
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("factory-loading.quickActions")}</h3>
            <Button className="w-full justify-between" onClick={compare} data-testid="button-compare-dispatch">
              {t("factory-loading.finalComparison")} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
            </Button>
            <ErrorBoundary resetKey={"dispatch-lifecycle-" + dispatchId}>
              <FactoryLoadingDispatchLifecycle
                key={dispatchId}
                orderId={orderId}
                dispatchId={dispatchId}
                companyId={companyId}
                status={selectedTrip.status}
                role={role}
                onChanged={onChanged}
                compact
              />
            </ErrorBoundary>
            <Button
              type="button"
              variant="outline"
              className="w-full justify-start"
              onClick={onRefresh}
              data-testid="button-refresh-trip-detail"
            >
              <RefreshCw className="me-2 h-4 w-4" /> {t("factory-loading.refresh")}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-border bg-card shadow-sm">
          <CardContent className="space-y-3 p-4">
            <h3 className="font-semibold">{t("factory-loading.tripSummary")}</h3>
            <div className="flex items-center justify-between rounded-lg bg-muted/30 p-3 text-sm">
              <span className="flex items-center gap-2">
                <Package className="h-4 w-4" /> {t("factory-loading.scannedBales")}
              </span>
              <strong className="font-mono">{printNumber(scanned)}</strong>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-muted/30 p-3 text-sm">
              <span className="flex items-center gap-2">
                <Weight className="h-4 w-4" /> {t("factory-loading.scannedWeight")}
              </span>
              <strong className="font-mono">
                {tNode("factory-loading.kg5", { printNumber: printNumber(weight, 2) })}
              </strong>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DispatchSection({
  selectedTrip,
  formatDisplayDateTime,
}: {
  selectedTrip: DispatchTrip;
  formatDisplayDateTime: (date: Date | string) => string;
}) {
  const { tNode, t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold sm:text-xl">
          {tNode("factory-loading.dispatch", {
            dispatchNumber: String(selectedTrip.dispatchNumber).padStart(3, "0"),
          })}
        </h2>
        <TripStatusBadge status={selectedTrip.status} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {tNode("factory-loading.createdBy", {
          createdAt: formatDisplayDateTime(selectedTrip.createdAt),
          createdByUsername: selectedTrip.createdByUsername || t("factory-loading.unknown"),
        })}
      </p>
    </div>
  );
}
