import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Truck, ArrowLeft } from "lucide-react";
import { useFactoryDispatchBatchScanState } from "./useFactoryDispatchBatchScanState";
import { FactoryDispatchBatchScanSummary } from "./FactoryDispatchBatchScanSummary";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

const FLASH_COLORS = {
  success: "bg-success-soft border-success text-success-soft-foreground",
  error: "bg-destructive-soft border-destructive text-destructive-soft-foreground",
  warn: "bg-warning-soft border-warning text-warning-soft-foreground",
};

const BACK_BUTTON = {
  variant: "ghost",
  size: "icon",
  "data-testid": "button-back",
  get "aria-label"() {
    return factoryLoadingText("factory-loading.back");
  },
} as const;

export default function FactoryDispatchBatchScan() {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const {
    batch,
    batchData,
    batchId,
    batchLoading,
    canScan,
    dispatchMutation,
    dispatchOpen,
    flash,
    flashMsg,
    handleScanKey,
    isCancelled,
    isDispatched,
    navigate,
    proformaProgress,
    removeMutation,
    removeScanId,
    rideScans,
    scanInput,
    scanMutation,
    scanRef,
    setDispatchOpen,
    setRemoveScanId,
    setScanInput,
    thisRide,
    totalAmount,
    totalWeight,
  } = useFactoryDispatchBatchScanState();

  if (batchLoading) {
    return (
      <div className="space-y-4 p-3 sm:p-6">
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!batchData || !batch || !thisRide) {
    return (
      <div className="flex flex-col items-center gap-3 p-3 py-16 text-muted-foreground sm:p-6">
        <AlertTriangle className="w-8 h-8" />
        <p>{t("factory-loading.rideOrBatchNot")}</p>
        <Button
          variant="outline"
          onClick={() => navigate(batchId ? `/factory/dispatch-batches/${batchId}` : "/factory/dispatch-batches")}
        >
          <ArrowLeft className="w-4 h-4 me-1 rtl:-scale-x-100" /> {t("factory-loading.back")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-col" data-testid="factory-dispatch-batch-scan-page">
      <div className="flex flex-wrap items-start gap-2 border-b px-3 py-3 sm:items-center sm:gap-3 sm:px-4">
        <Button {...BACK_BUTTON} onClick={() => navigate(`/factory/dispatch-batches/${batchId}`)}>
          <ArrowLeft className="w-4 h-4 rtl:-scale-x-100" />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-all font-mono font-semibold">{batch.batchNumber}</span>
            <span className="text-muted-foreground">·</span>
            <span className="wrap-break-word text-sm text-muted-foreground">{batchData.customerName}</span>
            <span className="text-muted-foreground">·</span>
            <span className="text-sm">{tNode("factory-loading.ride2", { rideNumber: thisRide.rideNumber })}</span>
            {thisRide.truckPlate && <span className="text-muted-foreground text-sm">({thisRide.truckPlate})</span>}
            <Badge
              className={
                thisRide.status === "LOADING"
                  ? "border-transparent bg-info-soft text-info-soft-foreground"
                  : thisRide.status === "DISPATCHED"
                    ? "bg-warning-soft text-warning-soft-foreground"
                    : "bg-muted text-muted-foreground"
              }
            >
              {thisRide.status}
            </Badge>
          </div>
          {batchData.proforma && (
            <p className="mt-0.5 wrap-break-word text-xs text-muted-foreground">{batchData.proforma.name}</p>
          )}
        </div>
        {!isDispatched && !isCancelled && batch.status !== "INVOICED" && (
          <Button
            onClick={() => setDispatchOpen(true)}
            disabled={rideScans.length === 0}
            className="w-full sm:w-auto"
            data-testid="button-dispatch-ride"
          >
            <Truck className="w-4 h-4 me-1.5" /> {t("factory-loading.markDispatched")}
          </Button>
        )}
      </div>

      <FactoryDispatchBatchScanSummary
        rideScans={rideScans}
        totalWeight={totalWeight}
        batch={batch}
        totalAmount={totalAmount}
        canScan={canScan}
        handleScanKey={handleScanKey}
        scanInput={scanInput}
        scanMutation={scanMutation}
        scanRef={scanRef}
        setScanInput={setScanInput}
        flash={flash}
        flashColors={FLASH_COLORS}
        flashMsg={flashMsg}
        isDispatched={isDispatched}
        isCancelled={isCancelled}
        setRemoveScanId={setRemoveScanId}
        proformaProgress={proformaProgress}
        batchData={batchData}
      />

      <AlertDialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-loading.markTruckAsDispatched")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tNode("factory-loading.rideHasBalesKg", {
                rideNumber: thisRide.rideNumber,
                count: <strong>{rideScans.length}</strong>,
                totalWeight: formatNumber(totalWeight),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("factory-loading.cancel")}</AlertDialogCancel>
            <DispatchingSection dispatchMutation={dispatchMutation} />
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!removeScanId}
        onOpenChange={(o) => {
          if (!o) setRemoveScanId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-loading.removeBale")}</AlertDialogTitle>
            <AlertDialogDescription>{t("factory-loading.thisBaleWillBe")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("factory-loading.keep")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => removeScanId && removeMutation.mutate(removeScanId)}
              disabled={removeMutation.isPending}
              className="bg-destructive text-destructive-foreground"
              data-testid="button-confirm-remove-scan"
            >
              {removeMutation.isPending ? t("factory-loading.removing") : t("factory-loading.removeBale2")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DispatchingSection({
  dispatchMutation,
}: {
  dispatchMutation: ReturnType<typeof useFactoryDispatchBatchScanState>["dispatchMutation"];
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <AlertDialogAction
      onClick={() => dispatchMutation.mutate()}
      disabled={dispatchMutation.isPending}
      data-testid="button-confirm-dispatch-ride"
    >
      {dispatchMutation.isPending ? t("factory-loading.dispatching") : t("factory-loading.markDispatched")}
    </AlertDialogAction>
  );
}
