import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { AlertTriangle, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ChangeLinkedProductDialog, type BarcodeLookupModel } from "./ChangeLinkedProductDialog";
import { SwapBaleDialog } from "./SwapBaleDialog";

export function BarcodeAdminDialogs({ model }: { model: BarcodeLookupModel }) {
  const referenceNumber = model.referenceResult?.labelPrint?.referenceNumber;
  const legacyMissingRecord = model.referenceResult?.legacyMissingRecord === true;
  const recoverRecordOnly = legacyMissingRecord || model.referenceResult?.baleInfo?.archivedRecord === true;
  const restoreBaleId =
    model.referenceResult?.baleInfo?.id ??
    (legacyMissingRecord ? model.referenceResult?.labelPrint?.productionBaleId : null);
  const { selectedCompany } = useCompany();
  const [locationId, setLocationId] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [stockEntryDate, setStockEntryDate] = useState("");
  const [confirmedStock, setConfirmedStock] = useState(false);
  const { data: recoveryLocations = [] } = useQuery<{ id: number; name: string; active?: boolean }[]>({
    queryKey: companyQueryKey("/api/locations", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id && legacyMissingRecord && model.showRestoreDeletedDialog),
  });
  const labelWeightKg = model.referenceResult?.labelPrint?.approxWeightKg;
  useEffect(() => {
    setLocationId("");
    setWeightKg(legacyMissingRecord ? String(labelWeightKg ?? "") : "");
    setTotalCost("");
    setStockEntryDate("");
    setConfirmedStock(false);
  }, [referenceNumber, legacyMissingRecord, labelWeightKg, selectedCompany?.id, model.showRestoreDeletedDialog]);
  const reconstructionReady =
    !legacyMissingRecord ||
    (Number(locationId) > 0 &&
      /^\d{1,10}(\.\d{1,3})?$/.test(weightKg) &&
      Number(weightKg) > 0 &&
      /^\d{1,10}(\.\d{1,7})?$/.test(totalCost) &&
      !!stockEntryDate &&
      confirmedStock);
  const releasingOpenLoading = ["DRAFT", "LOADING"].includes(model.returnToStockOrderInfo?.status ?? "");

  return (
    <>
      <Dialog
        open={model.showRestoreDeletedDialog}
        onOpenChange={(open) => {
          if (model.restoreDeletedMutation.isPending) return;
          model.setShowRestoreDeletedDialog(open);
          if (!open) model.setRestoreReason("");
        }}
      >
        <DialogContent className="max-w-md" data-testid="dialog-restore-deleted-bale">
          <DialogHeader>
            <DialogTitle>
              {legacyMissingRecord
                ? "Recover Missing Bale"
                : recoverRecordOnly
                  ? "Recover Deleted Bale Record"
                  : "Restore Deleted Bale to Stock"}
            </DialogTitle>
            <DialogDescription>
              <span className="block">
                {recoverRecordOnly ? "Recover the deleted record for " : "Restore "}
                <span className="font-mono font-semibold">{referenceNumber}</span>
                {legacyMissingRecord
                  ? " using the surviving label and deletion audit."
                  : recoverRecordOnly
                    ? " from audit history."
                    : " to its original location."}
              </span>
              <span className="mt-2 block">
                {recoverRecordOnly
                  ? "The bale will remain deleted. No inventory or accounting amounts will change."
                  : "The original stock debit will be reversed exactly once when applicable. The deletion record remains in the audit history."}
              </span>
            </DialogDescription>
          </DialogHeader>
          {legacyMissingRecord && (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                The original row is missing. Enter only verified historical details. This reconstructs a deleted record,
                not an additional stock receipt.
              </p>
              <label className="block">
                Original stock location
                <select
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                >
                  <option value="">Select verified location</option>
                  {recoveryLocations
                    .filter((l) => l.active !== false)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block">
                Verified weight (kg)
                <input
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  inputMode="decimal"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                />
              </label>
              <label className="block">
                Original total bale cost (company base currency)
                <input
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  inputMode="decimal"
                  value={totalCost}
                  onChange={(e) => setTotalCost(e.target.value)}
                  placeholder="Enter verified cost"
                />
              </label>
              <label className="block">
                Original stock entry date
                <input
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  type="date"
                  value={stockEntryDate}
                  onChange={(e) => setStockEntryDate(e.target.value)}
                />
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={confirmedStock}
                  onChange={(e) => setConfirmedStock(e.target.checked)}
                  className="mt-1"
                />
                I have physically verified this bale and confirmed it is already counted in ERP stock at the selected
                location.
              </label>
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="bale-restore-reason" className="text-sm font-medium">
              Reason for restoration
            </label>
            <Textarea
              id="bale-restore-reason"
              value={model.restoreReason}
              onChange={(event) => model.setRestoreReason(event.target.value)}
              placeholder="Why is this bale being returned to inventory?"
              maxLength={500}
              data-testid="input-restore-bale-reason"
            />
          </div>
          <DialogFooter className="gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() => model.setShowRestoreDeletedDialog(false)}
              disabled={model.restoreDeletedMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              disabled={
                model.restoreDeletedMutation.isPending ||
                !model.restoreReason.trim() ||
                !restoreBaleId ||
                !reconstructionReady
              }
              onClick={() => {
                const baleId = restoreBaleId;
                if (baleId && model.restoreReason.trim() && reconstructionReady) {
                  model.restoreDeletedMutation.mutate({
                    baleId,
                    reason: model.restoreReason.trim(),
                    ...(recoverRecordOnly ? { recoverRecordOnly: true } : {}),
                    ...(legacyMissingRecord
                      ? {
                          legacyReconstruction: {
                            locationId: Number(locationId),
                            weightKg,
                            totalCost,
                            stockEntryDate,
                            confirmedExistingStock: true as const,
                          },
                        }
                      : {}),
                  });
                }
              }}
              data-testid="button-confirm-restore-deleted-bale"
            >
              {model.restoreDeletedMutation.isPending
                ? "Restoring..."
                : recoverRecordOnly
                  ? "Confirm Recover Record"
                  : "Confirm Restore to Stock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={model.showDeleteDialog} onOpenChange={model.setShowDeleteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Bale Everywhere</DialogTitle>
            <DialogDescription>
              This will permanently soft-delete the factory bale record for{" "}
              <span className="font-mono font-semibold">{referenceNumber}</span>. The label print history will remain
              for audit purposes. This action cannot be undone from here.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() => model.setShowDeleteDialog(false)}
              disabled={model.deleteBaleMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={model.deleteBaleMutation.isPending}
              onClick={() => referenceNumber && model.deleteBaleMutation.mutate(referenceNumber)}
              data-testid="button-confirm-delete-bale"
            >
              {model.deleteBaleMutation.isPending ? "Deleting..." : "Yes, Delete Bale"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ChangeLinkedProductDialog model={model} referenceNumber={referenceNumber} />

      <SwapBaleDialog model={model} referenceNumber={referenceNumber} />

      <Dialog
        open={model.showReturnToStockDialog}
        onOpenChange={(open) => {
          if (!open) model.setShowReturnToStockDialog(false);
        }}
      >
        <DialogContent className="max-w-md" data-testid="dialog-return-to-stock">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Undo2 className="h-5 w-5 text-blue-500" />
              Return Bale to Stock
            </DialogTitle>
            <DialogDescription>
              Bale <span className="font-mono font-semibold">{referenceNumber}</span>
              {model.referenceResult?.baleInfo?.productName ? ` — ${model.referenceResult.baleInfo.productName}` : ""}
              {model.referenceResult?.baleInfo?.weightKg ? ` (${model.referenceResult.baleInfo.weightKg} kg)` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {model.orderInfoLoading ? (
              <div className="text-sm text-muted-foreground py-2">Loading order details...</div>
            ) : model.returnToStockOrderInfo ? (
              <>
                <div className="rounded-md border p-3 space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Order status</span>
                    <Badge variant="secondary" className="text-xs">
                      {model.returnToStockOrderInfo.status}
                    </Badge>
                  </div>
                  {model.returnToStockOrderInfo.invoiceNumber && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Invoice</span>
                      <span className="font-mono font-semibold">{model.returnToStockOrderInfo.invoiceNumber}</span>
                    </div>
                  )}
                  {model.returnToStockOrderInfo.customerName && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Customer</span>
                      <span>{model.returnToStockOrderInfo.customerName}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Current total</span>
                    <span className="font-mono">
                      $
                      {parseFloat(model.returnToStockOrderInfo.grandTotal || "0").toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Bales in order</span>
                    <span>{model.returnToStockOrderInfo.totalBalesInOrder}</span>
                  </div>
                </div>
                {model.returnToStockOrderInfo.totalBalesInOrder <= 1 && !releasingOpenLoading && (
                  <div className="flex items-start gap-2 p-3 rounded-md bg-destructive/10 text-destructive text-sm">
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                    <p>This is the last bale in the order. You must cancel the entire order instead.</p>
                  </div>
                )}
                {releasingOpenLoading && (
                  <p className="text-sm text-muted-foreground" data-testid="return-open-loading-info">
                    This bale will be removed from the current container loading and returned to available stock. The
                    loading's bale count, weight and totals will update. You can scan the same reference on another
                    loading immediately, even when this was the last bale in the current loading.
                  </p>
                )}
                {model.returnToStockOrderInfo.status === "FINALIZED" &&
                  model.returnToStockOrderInfo.totalBalesInOrder > 1 && (
                    <div className="flex items-start gap-2 p-3 rounded-md bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 text-sm">
                      <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                      <p>
                        This order is <strong>finalized</strong>. Removing this bale will reduce invoice{" "}
                        <strong>{model.returnToStockOrderInfo.invoiceNumber}</strong> and update the customer's balance.
                        Admin authorisation required.
                      </p>
                    </div>
                  )}
                {model.returnToStockOrderInfo.status !== "FINALIZED" &&
                  !releasingOpenLoading &&
                  model.returnToStockOrderInfo.totalBalesInOrder > 1 && (
                    <p className="text-sm text-muted-foreground">
                      The bale will be removed from this order and returned to stock. Order totals will be recalculated.
                    </p>
                  )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                No order linked to this bale — it will simply be returned to stock.
              </p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => model.setShowReturnToStockDialog(false)}
              data-testid="button-cancel-return-to-stock"
            >
              Cancel
            </Button>
            <Button
              disabled={
                model.returnToStockMutation.isPending ||
                model.orderInfoLoading ||
                (!releasingOpenLoading && (model.returnToStockOrderInfo?.totalBalesInOrder ?? 0) <= 1)
              }
              onClick={() => {
                const baleId = model.referenceResult?.baleInfo?.id;
                if (!baleId) return;
                const run = () => model.returnToStockMutation.mutate(baleId);
                if (model.returnToStockOrderInfo?.status === "FINALIZED")
                  model.wrapAdminAction(run, "Return Bale to Stock (Finalized Order)");
                else run();
              }}
              data-testid="button-confirm-return-to-stock"
            >
              {model.returnToStockMutation.isPending ? "Processing..." : "Return to Stock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
