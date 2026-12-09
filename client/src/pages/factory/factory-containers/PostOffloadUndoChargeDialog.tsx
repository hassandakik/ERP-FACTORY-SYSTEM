// Extracted from ./PostOffloadDialog.tsx
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import type { ContainerWithSupplier } from "@/pages/factory/factory-containers/otwHelpers";
import type { HistoryRow } from "@/pages/factory/factory-containers/postoffloaddialog/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { usePostOffloadDialogState } from "./usePostOffloadDialogState";
import type { ReactNode } from "react";

const REVERSAL_DATE_INPUT = { type: "date", "aria-label": "Reversal date", className: "w-48" } as const;

export function PostOffloadUndoChargeDialog({
  container,
  handleClose,
  undoCharge,
  isLegacy,
  undoLegacyRate,
  setUndoLegacyRate,
  undoDate,
  setUndoDate,
  setUndoCharge,
  handleConfirmUndo,
  undoMutation,
  AdminDialog,
}: {
  container: ContainerWithSupplier | null;
  handleClose: () => void;
  undoCharge: HistoryRow;
  isLegacy: boolean;
  undoLegacyRate: string;
  setUndoLegacyRate: Dispatch<SetStateAction<string>>;
  undoDate: string;
  setUndoDate: Dispatch<SetStateAction<string>>;
  setUndoCharge: Dispatch<SetStateAction<HistoryRow | null>>;
  handleConfirmUndo: () => void;
  undoMutation: ReturnType<typeof usePostOffloadDialogState>["undoMutation"];
  AdminDialog: ReactNode;
}) {
  return (
    <>
      <Dialog
        open={!!container}
        onOpenChange={(v) => {
          if (!v) handleClose();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" /> Undo Post-Offload Charge
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 text-sm">
            <p>This will reverse the following charge and all its downstream effects:</p>
            <div className="rounded-md border px-3 py-2 space-y-1">
              <p>
                <strong>{undoCharge.description}</strong>
              </p>
              <p className="text-muted-foreground">
                {undoCharge.currencyCode} {parseFloat(undoCharge.amount).toFixed(2)}
                {undoCharge.fxRateToUsd && undoCharge.currencyCode !== "USD"
                  ? ` × ${parseFloat(undoCharge.fxRateToUsd).toFixed(6)}`
                  : ""}
              </p>
            </div>
            <ul className="text-sm text-muted-foreground list-disc ps-4 space-y-0.5">
              <li>Container landed cost reverted</li>
              <li>Raw-stock cost per kg reverted</li>
              <li>Supplier locked rate reverted</li>
              <li>All linked mix-batch and bale costs reverted</li>
              <li>Linked voucher soft-deleted</li>
              <li>Reversing daybook entry created</li>
            </ul>
            {isLegacy && (
              <div className="rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/20 p-3 space-y-2">
                <p className="text-amber-800 dark:text-amber-300 font-medium flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> Legacy charge — original supplier rate required
                </p>
                <p className="text-xs text-muted-foreground">
                  Enter the supplier locked rate that was in effect immediately before this charge was applied.
                </p>
                <NumericInput
                  step="0.000001"
                  value={undoLegacyRate}
                  onChange={(e) => setUndoLegacyRate(e.target.value)}
                  placeholder="e.g. 0.607861"
                />
              </div>
            )}
            <div className="space-y-1">
              <label className="text-sm font-medium">Reversal date</label>
              <Input {...REVERSAL_DATE_INPUT} value={undoDate} onChange={(e) => setUndoDate(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setUndoCharge(null);
                setUndoLegacyRate("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmUndo}
              disabled={undoMutation.isPending || (isLegacy && !undoLegacyRate)}
            >
              {undoMutation.isPending ? "Undoing..." : "Confirm Undo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {AdminDialog}
    </>
  );
}
