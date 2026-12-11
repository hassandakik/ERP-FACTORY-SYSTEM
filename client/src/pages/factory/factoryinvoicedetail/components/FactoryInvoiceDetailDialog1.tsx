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

type Model = ReturnType<typeof useFactoryInvoiceDetailModel>;

// Reverting returns the order to the stage it was finalized from (Loading for
// loaded orders, otherwise Draft) and keeps its invoice number; see
// server/routes/factory/customer-orders/finalize-loading/unfinalize.ts.
export function FactoryInvoiceDetailDialog1({ model }: { model: Model }) {
  const { revertDialogOpen, setRevertDialogOpen, order, unfinalizeMutation } = model;
  if (!order) return null;

  return (
    <AlertDialog open={revertDialogOpen} onOpenChange={setRevertDialogOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revert this invoice?</AlertDialogTitle>
          <AlertDialogDescription>
            This will un-finalize {order.invoiceNumber || `Order #${order.id}`} and return it to Loading if it was
            loaded, otherwise to Draft. The invoice number is kept, its sale and charge entries are reversed, and its
            bales return to Reserved. Any recorded payments must be reversed first.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-unfinalize">Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => unfinalizeMutation.mutate()}
            disabled={unfinalizeMutation.isPending}
            data-testid="button-confirm-unfinalize"
          >
            {unfinalizeMutation.isPending ? "Reverting…" : "Revert invoice"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
