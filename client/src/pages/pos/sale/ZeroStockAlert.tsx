// "Out of stock" alert shown when the cashier picks an item the stock rule does not allow.
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface ZeroStockAlertDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemName: string;
}

/** The alert's own state; the row editor only reports which item was refused. */
export function useZeroStockAlert() {
  const [open, setOpen] = useState(false);
  const [itemName, setItemName] = useState("");
  return {
    setItemName,
    setOpen,
    dialogProps: { open, onOpenChange: setOpen, itemName } satisfies ZeroStockAlertDialogProps,
  };
}

export function ZeroStockAlertDialog({ open, onOpenChange, itemName }: ZeroStockAlertDialogProps) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-destructive" />
            {t("pos.pOSDialogs.outOfStock")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <span className="font-medium">{itemName}</span> {t("pos.pOSDialogs.cannotBeAddedBecauseItHas")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button onClick={() => onOpenChange(false)} data-testid="button-close-alert">
            OK
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
