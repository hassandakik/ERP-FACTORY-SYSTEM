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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

interface ShippingConfirmDialogsProps {
  pendingDeleteId: number | null;
  onCancelDelete: () => void;
  onConfirmDelete: (id: number) => void;
  pendingDoneId: number | null;
  onCancelDone: () => void;
  onConfirmDone: (id: number) => void;
}

/** The "Delete this record?" and "Mark as Done?" confirmations of the shipping page. */
export function ShippingConfirmDialogs({
  pendingDeleteId,
  onCancelDelete,
  onConfirmDelete,
  pendingDoneId,
  onCancelDone,
  onConfirmDone,
}: ShippingConfirmDialogsProps) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <>
      {/* Confirm delete */}
      <AlertDialog
        open={!!pendingDeleteId}
        onOpenChange={(v) => {
          if (!v) onCancelDelete();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-loading.deleteThisRecord")}</AlertDialogTitle>
            <AlertDialogDescription>{t("factory-loading.thisWillPermanentlyDelete")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("factory-loading.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground"
              onClick={() => {
                if (pendingDeleteId) onConfirmDelete(pendingDeleteId);
              }}
              data-testid="button-confirm-delete-row"
            >
              {t("factory-loading.yesDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm before marking done */}
      <AlertDialog
        open={!!pendingDoneId}
        onOpenChange={(v) => {
          if (!v) onCancelDone();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("factory-loading.markAsDone")}</AlertDialogTitle>
            <AlertDialogDescription>{t("factory-loading.thisWillMoveThe")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("factory-loading.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDoneId) onConfirmDone(pendingDoneId);
              }}
              data-testid="button-confirm-done"
            >
              {t("factory-loading.yesMarkAsDone")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
