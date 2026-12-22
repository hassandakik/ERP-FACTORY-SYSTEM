import { ViewUsdText } from "@/components/ViewUsd";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Loader2 } from "lucide-react";
import type { SpOffloadContainer } from "./spOffloadDialogTypes";
import { useSpOffloadDialogModel, deriveSpOffloadDialogView } from "./SpOffloadDialogModel";
import { SpOffloadDialogPostingPreview } from "./SpOffloadDialogPostingPreview";
import { SpOffloadLandedCharges } from "./SpOffloadLandedCharges";
import { FreshStartOffloadFields } from "./FreshStartOffloadFields";
import { formatNumber } from "@/lib/format/numbers";
export { fmt2 } from "./SpOffloadLandedCharges";

export interface SpOffloadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  container: SpOffloadContainer | null;
  onSuccess?: () => void;
}

export function SpOffloadDialog({ open, onOpenChange, container, onSuccess }: SpOffloadDialogProps) {
  const sp = useSpOffloadDialogModel({ open, onOpenChange, container, onSuccess });

  if (!container) return null;
  const costs = deriveSpOffloadDialogView({ container, sp });

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!sp.offloadMutation.isPending) {
          onOpenChange(v);
        }
      }}
    >
      <DialogContent className={sp.freshStartOtw ? "max-w-lg max-h-[90vh] overflow-y-auto" : "max-w-2xl max-h-[90vh] overflow-y-auto"}>
        <DialogHeader>
          <DialogTitle>Offload Container {sp.freshStartOtw && container.containerNumber}</DialogTitle>
          <DialogDescription>
            {sp.freshStartOtw ? "Enter charges, select a payment account for each charge, and choose a destination. The total cost per bale will be recalculated automatically." : container.supplierName}
            {!sp.freshStartOtw && container.containerNumber ? ` · ${container.containerNumber}` : ""}
            {!sp.freshStartOtw && ` · ${container.invoiceNumber}`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {sp.freshStartOtw ? <FreshStartOffloadFields sp={sp} costs={costs} /> : <>
          {/* Offload Location */}
          <div>
            <Label htmlFor="sp-offload-location">Offload Location</Label>
            <Select value={sp.selectedLocationId} onValueChange={sp.setSelectedLocationId}>
              <SelectTrigger id="sp-offload-location" className="mt-1" data-testid="select-sp-offload-location">
                <SelectValue placeholder="Select a location…" />
              </SelectTrigger>
              <SelectContent>
                {sp.locationsList.map((l) => (
                  <SelectItem key={l.id} value={String(l.id)}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Offload Date */}
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <Label htmlFor="sp-offload-date">Offload Date</Label>
              <Input
                id="sp-offload-date"
                type="date"
                value={sp.offloadDate}
                onChange={(e) => sp.setOffloadDate(e.target.value)}
                className="mt-1"
                data-testid="input-sp-offload-date"
              />
            </div>
            <div className="text-sm text-muted-foreground pt-5">
              {(container.lines || []).length} line{(container.lines || []).length !== 1 ? "s" : ""} ·{" "}
              {formatNumber(costs.totalQty, { maximumFractionDigits: 2 })} units
            </div>
          </div>

          <Separator />

          {/* Landed Charges */}
          <SpOffloadLandedCharges costs={costs} sp={sp} container={container} />

          {/* Cost Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-md border border-border bg-muted/20 p-3">
            <div>
              <p className="text-xs text-muted-foreground">Base Cost</p>
              <ViewUsdText as="p" className="font-semibold text-sm" value={costs.totalBaseCost} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Landed Charges</p>
              <ViewUsdText as="p" className="font-semibold text-sm" value={costs.totalLandedCost} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Final Stock Cost</p>
              <ViewUsdText as="p" className="font-semibold text-sm" value={costs.totalFinalCost} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">OTW Reversal</p>
              <ViewUsdText as="p" className="font-semibold text-sm" value={costs.invoiceTotal} />
            </div>
          </div>

          <Separator />

          <SpOffloadDialogPostingPreview sp={sp} costs={costs} container={container} />

          </>}
          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={sp.offloadMutation.isPending}
            >
              Cancel
            </Button>
            {sp.recordChanges.allowed && (
              <Button
                type="button"
                onClick={() => sp.offloadMutation.mutate()}
                disabled={sp.offloadMutation.isPending || (sp.freshStartOtw && !sp.canSubmitFreshStart)}
                data-testid="button-sp-confirm-offload"
              >
                {sp.offloadMutation.isPending && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
                {sp.freshStartOtw ? "Offload Container" : "Confirm Offload"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}