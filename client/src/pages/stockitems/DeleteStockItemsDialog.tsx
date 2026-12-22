// The delete confirmation for the checked items. The hook owns the dialog state and request.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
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
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { StockItemSelection } from "./stockItemsFeatureTypes";

export function invalidateStockItemLists() {
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
  void queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
}

export function useDeleteStockItemsDialog(selection: StockItemSelection, singleOnly = false) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const deleteMutation = useMutation({
    mutationFn: async (ids: number[]) => deleteStockItemsRequest(ids, singleOnly),
    onSuccess: () => {
      invalidateStockItemLists();
      selection.clear();
      toast({ title: "Deleted", description: "Stock items deleted successfully" });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Delete failed",
        description: error.message || "Failed to delete stock items",
        variant: "destructive",
      });
    },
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
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="dialog-confirm-delete">
        <AlertDialogHeader>
          <AlertDialogTitle>Confirm Deletion</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete {count} stock {count === 1 ? "item" : "items"}? This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive hover:bg-destructive/90"
            data-testid="button-confirm-delete"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function deleteStockItemsRequest(ids: number[], singleOnly: boolean) {
  if (!singleOnly) return apiRequest("POST", STOCK_ITEMS_PATHS.bulkDelete, { ids });
  if (ids.length !== 1) throw new Error("Select one stock item for verified deletion.");
  return apiRequest("DELETE", API.stockItems.list.path + "/" + ids[0]);
}
