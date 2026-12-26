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

// Reverting returns the order to the stage it was finalized from (Loading for
// loaded orders, otherwise Draft) and keeps its invoice number; see
// server/routes/factory/customer-orders/finalize-loading/unfinalize.ts.
export function FactoryInvoiceDetailDialog1({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  const { revertDialogOpen, setRevertDialogOpen, order, unfinalizeMutation } = model;
  if (!order) return null;

  return (
    <AlertDialog open={revertDialogOpen} onOpenChange={setRevertDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("factory-sales.revertThisInvoice")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("factory-sales.thisWillUnFinalize", {
              invoiceNumber: order.invoiceNumber || t("factory-sales.order", { id: String(order.id) }),
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-unfinalize">{t("factory-sales.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => unfinalizeMutation.mutate()}
            disabled={unfinalizeMutation.isPending}
            data-testid="button-confirm-unfinalize"
          >
            {unfinalizeMutation.isPending ? t("factory-sales.reverting") : t("factory-sales.revertInvoice")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
