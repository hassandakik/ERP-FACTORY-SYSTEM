import { Wrench } from "lucide-react";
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
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

export function FactoryPendingInvoiceVerifyDialog6({ model }: { model: Model }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { showFixBalesDialog, setShowFixBalesDialog, forceSyncMutation } = model;
  return (
    <AlertDialog open={showFixBalesDialog} onOpenChange={setShowFixBalesDialog}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("factory-sales.fixBaleStatuses")}</AlertDialogTitle>
          <AlertDialogDescription>{t("factory-sales.thisWillMarkAll")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-fix-bales">{t("factory-sales.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => forceSyncMutation.mutate()} data-testid="button-confirm-fix-bales">
            <Wrench className="me-2 h-4 w-4" />
            {t("factory-sales.fixBaleStatuses")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
