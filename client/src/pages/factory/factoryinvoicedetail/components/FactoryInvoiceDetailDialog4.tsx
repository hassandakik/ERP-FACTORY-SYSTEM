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
import type { useFactoryInvoiceDetailModel } from "../useFactoryInvoiceDetailModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

type Model = ReturnType<typeof useFactoryInvoiceDetailModel>;

export function FactoryInvoiceDetailDialog4({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { removeBaleState, setRemoveBaleState, removeBaleMutation } = model;
  return (
    <AlertDialog
      open={removeBaleState !== null}
      onOpenChange={(open) => {
        if (!open) setRemoveBaleState(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("factory-sales.removeBaleFromInvoice")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("factory-sales.baleWillBeRemoved", {
              reference: <span className="font-mono font-medium">{removeBaleState?.reference}</span>,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-remove-bale">{t("factory-sales.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => removeBaleState && removeBaleMutation.mutate(removeBaleState.orderBaleId)}
            disabled={removeBaleMutation.isPending}
            data-testid="button-confirm-remove-bale"
            className="bg-destructive text-destructive-foreground"
          >
            {removeBaleMutation.isPending ? t("factory-sales.removing") : t("factory-sales.remove")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
