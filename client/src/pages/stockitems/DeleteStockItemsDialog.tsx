// The delete confirmation for the checked items. The hook owns the dialog state and request.
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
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
import { API } from "@/lib/api/endpoints";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { StockItemSelection } from "./stockItemsFeatureTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";

export function invalidateStockItemLists() {
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
}

export function useDeleteStockItemsDialog(selection: StockItemSelection, singleOnly = false) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const [open, setOpen] = useState(false);
  const deleteMutation = useSaveAction({
    mutationFn: async (ids: number[]) => deleteStockItemsRequest(ids, singleOnly),
    success: { title: t("stock-items.deleted"), description: t("stock-items.stockItemsDeletedSuccessfully") },
    onSaved: () => {
      invalidateStockItemLists();
      selection.clear();
    },
    errorTitle: t("stock-items.deleteFailed2"),
    errorFallback: t("stock-items.failedToDeleteStock"),
  });
  return {
    open: () => setOpen(true),
    dialogProps: {
      open,
      onOpenChange: setOpen,
      count: selection.selectedIds.length,
      onConfirm: () => {
        deleteMutation.mutate(selection.selectedIds);
        setOpen(false);
      },
    },
  };
}

export function DeleteStockItemsDialog({
  open,
  onOpenChange,
  count,
  onConfirm,
}: ReturnType<typeof useDeleteStockItemsDialog>["dialogProps"]) {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="dialog-confirm-delete">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("stock-items.confirmDeletion")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("stock-items.areYouSureYou", { count: Number(count), count2: count })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete">{t("stock-items.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive hover:bg-destructive/90"
            data-testid="button-confirm-delete"
          >
            {t("stock-items.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function deleteStockItemsRequest(ids: number[], singleOnly: boolean) {
  if (!singleOnly) return apiRequest("POST", STOCK_ITEMS_PATHS.bulkDelete, { ids });
  if (ids.length !== 1) throw new Error(stockItemsText("stock-items.selectOneStockItem"));
  return apiRequest("DELETE", API.stockItems.list.path + "/" + ids[0]);
}
