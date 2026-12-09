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
import { fmt, useFactoryDispatchBatchScanState } from "./useFactoryDispatchBatchScanState";
import { FactoryDispatchBatchScanSummary } from "./FactoryDispatchBatchScanSummary";

const BACK_BUTTON = { variant: "ghost", size: "icon", "data-testid": "button-back", "aria-label": "Back" } as const;

export default function FactoryDispatchBatchScan() {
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
        <p>Ride or batch not found</p>
        <Button
          variant="outline"
          onClick={() => navigate(batchId ? `/factory/dispatch-batches/${batchId}` : "/factory/dispatch-batches")}
        >
          <ArrowLeft className="w-4 h-4 me-1 rtl:-scale-x-100" /> Back
        </Button>
      </div>
    );
  }

  const totalWeight = rideScans.reduce((s, sc) => s + parseFloat(sc.weightKg || "0"), 0);
  const totalAmount = rideScans.reduce((s, sc) => s + parseFloat(sc.amount || "0"), 0);

  const proformaProgress = (batchData?.proformaLines || []).map((pl) => {
    const at = batchData?.articleTotals.find((a) => a.articleCode === pl.articleCode);
    const scanned = parseInt(String(at?.scannedQty || 0));
    return {
      articleCode: pl.articleCode,
      productName: pl.productName,
      proformaQty: pl.quantity,
      scannedQty: scanned,
      remaining: pl.quantity - scanned,
      isOver: scanned > pl.quantity,
    };
  });

  const flashColors = {
    success: "bg-green-100 border-green-400 text-green-800 dark:bg-green-900 dark:border-green-700 dark:text-green-200",
    error: "bg-red-100 border-red-400 text-red-800 dark:bg-red-900 dark:border-red-700 dark:text-red-200",
    warn: "bg-amber-100 border-amber-400 text-amber-800 dark:bg-amber-900 dark:border-amber-700 dark:text-amber-200",
  };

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
            <span className="text-sm">Ride #{thisRide.rideNumber}</span>
            {thisRide.truckPlate && <span className="text-muted-foreground text-sm">({thisRide.truckPlate})</span>}
            <Badge
              className={
                thisRide.status === "LOADING"
                  ? "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
                  : thisRide.status === "DISPATCHED"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200"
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
            <Truck className="w-4 h-4 me-1.5" /> Mark Dispatched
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
        flashColors={flashColors}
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
            <AlertDialogTitle>Mark Truck as Dispatched?</AlertDialogTitle>
            <AlertDialogDescription>
              Ride #{thisRide.rideNumber} has <strong>{rideScans.length}</strong> bales ({fmt(totalWeight)} kg). After
              dispatching, scanning will be locked for this ride.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => dispatchMutation.mutate()}
              disabled={dispatchMutation.isPending}
              data-testid="button-confirm-dispatch-ride"
            >
              {dispatchMutation.isPending ? "Dispatching..." : "Mark Dispatched"}
            </AlertDialogAction>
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
            <AlertDialogTitle>Remove Bale?</AlertDialogTitle>
            <AlertDialogDescription>
              This bale will be removed from the scan list and returned to IN_STOCK.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => removeScanId && removeMutation.mutate(removeScanId)}
              disabled={removeMutation.isPending}
              className="bg-destructive text-destructive-foreground"
              data-testid="button-confirm-remove-scan"
            >
              {removeMutation.isPending ? "Removing..." : "Remove Bale"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
