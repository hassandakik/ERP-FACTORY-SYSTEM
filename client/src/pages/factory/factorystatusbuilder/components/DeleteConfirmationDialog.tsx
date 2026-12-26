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
import type { PendingDelete } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

interface DeleteConfirmationDialogProps {
  pendingDelete: PendingDelete | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (pending: PendingDelete) => void;
}

export function DeleteConfirmationDialog({ pendingDelete, onOpenChange, onConfirm }: DeleteConfirmationDialogProps) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  return (
    <AlertDialog open={!!pendingDelete} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {tNode("factory-setup.delete3", {
              value:
                pendingDelete?.type === "row"
                  ? t("factory-setup.row")
                  : pendingDelete?.type === "col"
                    ? t("factory-setup.column")
                    : t("factory-setup.page"),
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("factory-setup.areYouSureYou", {
              label: <span className="font-medium">"{pendingDelete?.label}"</span>,
              value:
                pendingDelete?.type === "row"
                  ? ` ${t("factory-setup.allDataInThis")}`
                  : pendingDelete?.type === "col"
                    ? ` ${t("factory-setup.allDataInThis2")}`
                    : ` ${t("factory-setup.thisPageAndAll")}`,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("factory-setup.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => pendingDelete && onConfirm(pendingDelete)}
          >
            {t("factory-setup.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
