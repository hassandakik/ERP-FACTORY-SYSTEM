// Extracted from ./BarcodeAdminDialogs.tsx
import { AlertTriangle, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { type BarcodeLookupModel } from "./BarcodeAdminDialogsSection1";

export function BarcodeAdminDialogsSection2({
  model,
  referenceNumber,
}: {
  model: { model: BarcodeLookupModel }["model"];
  referenceNumber: string | undefined;
}) {
  return (
    <Dialog
      open={model.showSwapDialog}
      onOpenChange={(open) => {
        if (!open) {
          model.setShowSwapDialog(false);
          model.setSwapRef("");
          model.setSwapPreview(null);
        }
      }}
    >
      <DialogContent className="max-w-md" data-testid="dialog-swap-bale">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5 text-amber-500" />
            Swap Bale
          </DialogTitle>
          <DialogDescription>
            Replace <span className="font-mono font-semibold">{referenceNumber}</span> with another in-stock bale. The
            current bale returns to stock; the replacement takes its place in the order.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Replacement Bale Reference</p>
            <div className="flex gap-2">
              <Input
                placeholder="e.g. REF200012"
                value={model.swapRef}
                onChange={(event) => {
                  model.setSwapRef(event.target.value);
                  model.setSwapPreview(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && model.swapRef.trim()) model.swapPreviewMutation.mutate(model.swapRef);
                }}
                data-testid="input-swap-ref"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!model.swapRef.trim() || model.swapPreviewMutation.isPending}
                onClick={() => model.swapPreviewMutation.mutate(model.swapRef)}
                data-testid="button-lookup-swap-ref"
              >
                {model.swapPreviewMutation.isPending ? "Looking…" : "Look Up"}
              </Button>
            </div>
          </div>

          {model.swapPreview && (
            <div className="rounded-md border p-3 space-y-2 text-sm">
              <p className="font-medium text-muted-foreground text-xs uppercase tracking-wide">Replacement Bale</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div>
                  <p className="text-xs text-muted-foreground">Reference</p>
                  <p className="font-mono font-semibold">{model.swapPreview.referenceNumber}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Status</p>
                  <p>
                    {model.swapPreview.status === "IN_STOCK" ? (
                      <span className="text-green-600 dark:text-green-400 font-medium">In Stock</span>
                    ) : (
                      <span className="text-destructive font-medium">{model.swapPreview.status}</span>
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Product</p>
                  <p>{model.swapPreview.productName ?? "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Weight</p>
                  <p>{model.swapPreview.weightKg} KG</p>
                </div>
                {model.swapPreview.articleCode && (
                  <div>
                    <p className="text-xs text-muted-foreground">Article Code</p>
                    <p className="font-mono">{model.swapPreview.articleCode}</p>
                  </div>
                )}
              </div>
              {model.swapPreview.status !== "IN_STOCK" && (
                <div className="flex items-start gap-2 p-2 rounded-md bg-destructive/10 text-destructive text-xs">
                  <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <p>This bale is not IN_STOCK. Only in-stock bales can be used as replacements.</p>
                </div>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            The price used in the order remains unchanged. Order totals will be recalculated based on the replacement
            bale's weight.
          </p>
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => {
              model.setShowSwapDialog(false);
              model.setSwapRef("");
              model.setSwapPreview(null);
            }}
            data-testid="button-cancel-swap"
          >
            Cancel
          </Button>
          <Button
            disabled={!model.swapPreview || model.swapPreview.status !== "IN_STOCK" || model.swapMutation.isPending}
            onClick={() => {
              if (!referenceNumber || !model.swapPreview) return;
              model.swapMutation.mutate({
                currentBaleRef: referenceNumber,
                replacementBaleRef: model.swapPreview.referenceNumber,
              });
            }}
            data-testid="button-confirm-swap"
          >
            {model.swapMutation.isPending ? "Swapping…" : "Confirm Swap"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
