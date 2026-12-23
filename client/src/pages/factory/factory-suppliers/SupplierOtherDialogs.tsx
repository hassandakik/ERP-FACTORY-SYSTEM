import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";

type FactorySuppliersModel = ReturnType<typeof useFactorySuppliersModel>;
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Package } from "lucide-react";

interface SupplierOtherDialogsProps {
  editObComm: null | { rawStockId: number; amount: string; currencyCode: string; personName: string; notes: string };
  setEditObComm: FactorySuppliersModel["setEditObComm"];
  updateObCommissionMutation: FactorySuppliersModel["updateObCommissionMutation"];
  wrapAdminAction: (fn: () => void, title: string) => void;
}

export function SupplierOtherDialogs({
  editObComm,
  setEditObComm,
  updateObCommissionMutation,
  wrapAdminAction,
}: SupplierOtherDialogsProps) {
  return (
    <Dialog
      open={!!editObComm}
      onOpenChange={(open) => {
        if (!open) setEditObComm(null);
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            Edit OB Commission
          </DialogTitle>
        </DialogHeader>
        {editObComm && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="factory-supplier-otherdialogs-11">Amount</Label>
                <NumericInput
                  id="factory-supplier-otherdialogs-11"
                  step="0.01"
                  value={editObComm.amount}
                  onChange={(e) => setEditObComm((p) => (p ? { ...p, amount: e.target.value } : null))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="factory-supplier-otherdialogs-12">Currency</Label>
                <Input
                  id="factory-supplier-otherdialogs-12"
                  value={editObComm.currencyCode}
                  onChange={(e) =>
                    setEditObComm((p) => (p ? { ...p, currencyCode: e.target.value.toUpperCase() } : null))
                  }
                  maxLength={10}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="factory-supplier-otherdialogs-13">Person / Broker</Label>
              <Input
                id="factory-supplier-otherdialogs-13"
                value={editObComm.personName}
                onChange={(e) => setEditObComm((p) => (p ? { ...p, personName: e.target.value } : null))}
                placeholder="Name (optional)"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="factory-supplier-otherdialogs-14">Notes</Label>
              <Input
                id="factory-supplier-otherdialogs-14"
                value={editObComm.notes}
                onChange={(e) => setEditObComm((p) => (p ? { ...p, notes: e.target.value } : null))}
                placeholder="Notes (optional)"
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setEditObComm(null)}>
            Cancel
          </Button>
          <Button
            disabled={updateObCommissionMutation.isPending || !editObComm?.amount}
            onClick={() =>
              wrapAdminAction(
                () =>
                  editObComm &&
                  updateObCommissionMutation.mutate({
                    rawStockId: editObComm.rawStockId,
                    commissionAmount: editObComm.amount,
                    commissionCurrencyCode: editObComm.currencyCode,
                    commissionPersonName: editObComm.personName,
                    // The statement does not return the saved notes, so an empty box means "unchanged".
                    commissionNotes: editObComm.notes || undefined,
                  }),
                "Save Commission"
              )
            }
          >
            {updateObCommissionMutation.isPending ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
