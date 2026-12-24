import type { ReactNode } from "react";
import { AlertTriangle, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { BarcodeLookupModel } from "./ChangeLinkedProductDialog";

type OrderInfo = NonNullable<BarcodeLookupModel["returnToStockOrderInfo"]>;

function OrderRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function ReturnToStockOrderSummary({ info }: { info: OrderInfo }) {
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="rounded-md border p-3 space-y-1.5 text-sm">
      <OrderRow label="Order status">
        <Badge variant="secondary" className="text-xs">
          {info.status}
        </Badge>
      </OrderRow>
      {info.invoiceNumber && (
        <OrderRow label="Invoice">
          <span className="font-mono font-semibold">{info.invoiceNumber}</span>
        </OrderRow>
      )}
      {info.customerName && (
        <OrderRow label="Customer">
          <span>{info.customerName}</span>
        </OrderRow>
      )}
      <OrderRow label="Current total">
        <span className="font-mono">{formatUsd(parseFloat(info.grandTotal || "0"))}</span>
      </OrderRow>
      <OrderRow label="Bales in order">
        <span>{info.totalBalesInOrder}</span>
      </OrderRow>
    </div>
  );
}

function ReturnToStockOrderNotices({ info, releasingOpenLoading }: { info: OrderInfo; releasingOpenLoading: boolean }) {
  const multipleBales = info.totalBalesInOrder > 1;
  return (
    <>
      {!multipleBales && !releasingOpenLoading && (
        <div className="flex items-start gap-2 p-3 rounded-md bg-destructive/10 text-destructive text-sm">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <p>This is the last bale in the order. You must cancel the entire order instead.</p>
        </div>
      )}
      {releasingOpenLoading && (
        <p className="text-sm text-muted-foreground" data-testid="return-open-loading-info">
          This bale will be removed from the current container loading and returned to available stock. The loading's
          bale count, weight and totals will update. You can scan the same reference on another loading immediately,
          even when this was the last bale in the current loading.
        </p>
      )}
      {info.status === "FINALIZED" && multipleBales && (
        <div className="flex items-start gap-2 p-3 rounded-md bg-warning-soft text-warning-soft-foreground text-sm">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <p>
            This order is <strong>finalized</strong>. Removing this bale will reduce invoice{" "}
            <strong>{info.invoiceNumber}</strong> and update the customer's balance. Admin authorisation required.
          </p>
        </div>
      )}
      {info.status !== "FINALIZED" && !releasingOpenLoading && multipleBales && (
        <p className="text-sm text-muted-foreground">
          The bale will be removed from this order and returned to stock. Order totals will be recalculated.
        </p>
      )}
    </>
  );
}

function ReturnToStockFooter({
  model,
  releasingOpenLoading,
}: {
  model: BarcodeLookupModel;
  releasingOpenLoading: boolean;
}) {
  const onConfirm = () => {
    const baleId = model.referenceResult?.baleInfo?.id;
    if (!baleId) return;
    const run = () => model.returnToStockMutation.mutate(baleId);
    if (model.returnToStockOrderInfo?.status === "FINALIZED")
      model.wrapAdminAction(run, "Return Bale to Stock (Finalized Order)");
    else run();
  };
  return (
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
          (!releasingOpenLoading &&
            model.returnToStockOrderInfo !== null &&
            (model.returnToStockOrderInfo?.totalBalesInOrder ?? 0) <= 1)
        }
        onClick={onConfirm}
        data-testid="button-confirm-return-to-stock"
      >
        {model.returnToStockMutation.isPending ? "Processing..." : "Return to Stock"}
      </Button>
    </DialogFooter>
  );
}

export function ReturnToStockDialog({
  model,
  referenceNumber,
}: {
  model: BarcodeLookupModel;
  referenceNumber: string | undefined;
}) {
  const releasingOpenLoading = ["DRAFT", "LOADING"].includes(model.returnToStockOrderInfo?.status ?? "");
  const bale = model.referenceResult?.baleInfo;
  const info = model.returnToStockOrderInfo;
  return (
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
            {bale?.productName ? ` — ${bale.productName}` : ""}
            {bale?.weightKg ? ` (${bale.weightKg} kg)` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          {model.orderInfoLoading ? (
            <div className="text-sm text-muted-foreground py-2">Loading order details...</div>
          ) : info ? (
            <>
              <ReturnToStockOrderSummary info={info} />
              <ReturnToStockOrderNotices info={info} releasingOpenLoading={releasingOpenLoading} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {info === null
                ? "No order linked to this bale — it will simply be returned to stock."
                : "Failed to load order details"}
            </p>
          )}
        </div>
        <ReturnToStockFooter model={model} releasingOpenLoading={releasingOpenLoading} />
      </DialogContent>
    </Dialog>
  );
}
