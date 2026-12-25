import { saveErrorToast } from "@/lib/saveErrorToast";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { releaseDebtEnglish } from "@/i18n/finalCloseoutTranslations";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { LOCATION_INVENTORY_PATHS as PATHS } from "@/lib/api/locationInventoryReads";
import type { InventoryLocation, RenameLocationVariables } from "./locationInventoryTypes";
import type { OpenLocationDialog } from "./locationInventoryFeatureTypes";

export interface RenameLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  setName: (name: string) => void;
  deduction: string;
  setDeduction: (deduction: string) => void;
  onSave: () => void;
  isPending: boolean;
}

/** Owns the Rename Location dialog: the location being edited, its inputs and the PATCH request. */
export function useRenameLocationDialog(onLocationUpdated: (updated: InventoryLocation) => void): {
  open: OpenLocationDialog;
  dialogProps: RenameLocationDialogProps;
} {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState<InventoryLocation | null>(null);
  const [name, setName] = useState("");
  const [deduction, setDeduction] = useState("");

  const mutation = useMutation({
    mutationFn: async ({ id, name: newName, supplierPartnerPayableDeductionPerQty }: RenameLocationVariables) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const payload: Record<string, unknown> = { name: newName };
      if (supplierPartnerPayableDeductionPerQty !== undefined)
        payload.supplierPartnerPayableDeductionPerQty = supplierPartnerPayableDeductionPerQty;
      const res = await apiRequest("PATCH", PATHS.location(id), payload);
      return res.json();
    },
    onSuccess: (updated) => {
      toast({ title: "Location renamed", description: `Renamed to "${updated.name}".` });
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      onLocationUpdated(updated);
      setOpen(false);
    },
    onError: saveErrorToast(toast, { title: "Update failed" }),
  });

  const openFor: OpenLocationDialog = (loc, e) => {
    e?.stopPropagation();
    setLocation(loc);
    setName(loc.name);
    setDeduction(parseFloat(String(loc.supplierPartnerPayableDeductionPerQty ?? "0")).toString());
    setOpen(true);
  };

  return {
    open: openFor,
    dialogProps: {
      open,
      onOpenChange: setOpen,
      name,
      setName,
      deduction,
      setDeduction,
      onSave: () => {
        if (!location) return;
        mutation.mutate({
          id: location.id,
          name,
          supplierPartnerPayableDeductionPerQty: parseFloat(deduction),
        });
      },
      isPending: mutation.isPending,
    },
  };
}

export function RenameLocationDialog({
  open,
  onOpenChange,
  name,
  setName,
  deduction,
  setDeduction,
  onSave,
  isPending,
}: RenameLocationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{releaseDebtEnglish("Rename Location")}</DialogTitle>
          <DialogDescription>Update the name and settings for this location.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="rename-input">{releaseDebtEnglish("Location Name")}</Label>
            <Input
              id="rename-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={releaseDebtEnglish("Enter new name")}
              data-testid="input-rename-location"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="deduction-input">{releaseDebtEnglish("Supplier Partner Deduction (per BL)")}</Label>
            <NumericInput
              id="deduction-input"
              step="0.01"
              value={deduction}
              onChange={(e) => setDeduction(e.target.value)}
              placeholder="0.00"
              data-testid="input-rename-deduction"
            />
            <p className="text-[11px] text-muted-foreground">
              {releaseDebtEnglish("Amount automatically deducted from SP payables for this location.")}
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={onSave} disabled={isPending || !name.trim()} data-testid="button-confirm-rename">
            {isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
