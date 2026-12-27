import { Loader2, X } from "lucide-react";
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
import type { useFactoryStockAllocationV5Model } from "../useFactoryStockAllocationV5Model";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryStockAllocationV5Model>;
export function FactoryStockAllocationV5Dialog7({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { cancelDialog, setCancelDialog, cancelContainerMut } = model;
  return (
    <AlertDialog
      open={cancelDialog?.status === "LOADING"}
      onOpenChange={(open) => {
        if (!open) setCancelDialog(null);
      }}
    >
      <AlertDialogContent className="max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-destructive">
            <X className="h-4 w-4" />
            {t("factory-sales.cancelLoadingContainer")}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-3 pt-1">
              <p>
                {tNode("factory-sales.youAreAboutTo2", {
                  containerName: <span className="font-semibold text-foreground">{cancelDialog?.containerName}</span>,
                })}
              </p>
              <p className="text-xs bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
                {t("factory-sales.allScannedBaleLinks")}
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel data-testid="button-v5-cancel-ct-dismiss">
            {t("factory-sales.keepContainer")}
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => cancelDialog && cancelContainerMut.mutate({ orderId: cancelDialog.orderId })}
            disabled={cancelContainerMut.isPending}
            data-testid="button-v5-cancel-ct-confirm"
          >
            {cancelContainerMut.isPending ? (
              <>
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
                {t("factory-sales.cancelling")}
              </>
            ) : (
              t("factory-sales.yesCancelIt")
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
