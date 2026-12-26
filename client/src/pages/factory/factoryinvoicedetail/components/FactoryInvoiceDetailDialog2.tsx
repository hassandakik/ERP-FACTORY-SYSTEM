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

export function FactoryInvoiceDetailDialog2({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { deleteDialogOpen, setDeleteDialogOpen, order, deleteMutation } = model;
  if (!order) return null;

  return (
    <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("factory-sales.deleteInvoice")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("factory-sales.thisWillPermanentlyDelete", {
              invoiceNumber: order.invoiceNumber || `#${order.id}`,
              customerName: order.customerName,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete">{t("factory-sales.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => deleteMutation.mutate(order.id)} data-testid="button-confirm-delete">
            {t("factory-sales.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
