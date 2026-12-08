// Extracted from ./VoucherDetailsDialog.tsx
import { Pencil } from "lucide-react";
import { DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Voucher } from "@/pages/daybook/types";
import type { PurchaseOrderDialogData } from "@/pages/daybook/voucherdetailsdialog/types";
import { purchaseOrderLinks } from "@/pages/daybook/voucherdetailsdialog/purchaseOrderLinks";

export function VoucherDetailsDialogFooter({
  onOpenChange,
  mayCorrectFx,
  setCorrectFxOpen,
  isAutomaticFx,
  canEdit,
  selectedVoucher,
  purchaseOrderData,
  navigate,
  handleEdit,
}: {
  onOpenChange: (open: boolean) => void;
  mayCorrectFx: boolean;
  setCorrectFxOpen: Dispatch<SetStateAction<boolean>>;
  isAutomaticFx: boolean;
  canEdit: (v: Voucher) => boolean;
  selectedVoucher: Voucher;
  purchaseOrderData: PurchaseOrderDialogData | null;
  navigate: (path: string) => void;
  handleEdit: (v: Voucher) => void;
}) {
  return (
    <DialogFooter className="gap-2 pt-2 border-t">
      <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-close-view-dialog">
        Close
      </Button>
      {mayCorrectFx && (
        <Button
          onClick={() => {
            onOpenChange(false);
            setCorrectFxOpen(true);
          }}
          data-testid="button-correct-automatic-fx"
        >
          Correct FX
        </Button>
      )}
      {!isAutomaticFx && canEdit(selectedVoucher) && (
        <Button
          onClick={() => {
            onOpenChange(false);
            if (selectedVoucher.voucherType === "Purchase" && purchaseOrderData?.id) {
              navigate(purchaseOrderLinks(purchaseOrderData, window.location.pathname).edit);
            } else {
              handleEdit(selectedVoucher);
            }
          }}
          data-testid="button-edit-from-view-dialog"
        >
          <Pencil className="w-4 h-4 mr-2" />
          Edit
        </Button>
      )}
    </DialogFooter>
  );
}
