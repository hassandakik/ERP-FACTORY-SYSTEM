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
import { Loader2 } from "lucide-react";
import type { ConfirmDialogProps } from "./useLocationConfirmDialogs";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

export function DeleteLocationDialog({
  open,
  onOpenChange,
  busy,
  onConfirm,
  locationName,
}: ConfirmDialogProps & { locationName: string | undefined }) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("location-inventory.deleteLocation")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("location-inventory.areYouSureYou", { locationName: <strong>{locationName}</strong> })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("location-inventory.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-delete-location"
          >
            {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
            {t("location-inventory.deleteLocation")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ArchiveGroupDialog({
  open,
  onOpenChange,
  busy,
  onConfirm,
  locationName,
  groupName,
}: ConfirmDialogProps & { locationName: string | undefined; groupName: string | undefined }) {
  const { t, tNode } = useModuleTranslation(locationInventoryCatalog);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("location-inventory.archiveStockGroup")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("location-inventory.areYouSureYou2", {
              groupName: <strong>{groupName}</strong>,
              locationName: <strong>{locationName}</strong>,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("location-inventory.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            disabled={busy}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            data-testid="button-confirm-archive-group"
          >
            {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null}
            {t("location-inventory.archiveGroup")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
