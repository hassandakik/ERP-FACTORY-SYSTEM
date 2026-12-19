// The two dialog forms of the Stock Items page: assign a category to the checked items, and
// adjust stock by hand. Each hook owns its dialog state and request; the adjust hook also owns
// the full item list it offers (read when the dialog is opened).
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest } from "@/lib/queryClient";
import type { StockCategory } from "./types";
import type { StockItemSelection } from "./stockItemsFeatureTypes";
import { invalidateStockItemLists } from "./DeleteStockItemsDialog";
export function useAssignCategoryDialog(selection: StockItemSelection, stockCategories: StockCategory[]) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [pendingCategoryId, setPendingCategoryId] = useState("");
  const assignCategoryMutation = useMutation({
    mutationFn: async ({ ids, categoryId }: { ids: number[]; categoryId: number | null }) =>
      apiRequest("POST", STOCK_ITEMS_PATHS.bulkAssignCategory, { ids, categoryId }),
    onSuccess: () => {
      invalidateStockItemLists();
      selection.clear();
      setOpen(false);
      setPendingCategoryId("");
      toast({ title: "Updated", description: "Category assigned successfully" });
    },
    onError: (error: ClientErrorLike) => {
      if (error._handledGlobally) return;
      toast({
        title: "Update failed",
        description: error.message || "Failed to assign category",
        variant: "destructive",
      });
    },
  });
  return {
    open: () => {
      setPendingCategoryId("");
      setOpen(true);
    },
    dialogProps: {
      open,
      onOpenChange: setOpen,
      count: selection.selectedIds.length,
      stockCategories,
      pendingCategoryId,
      setPendingCategoryId,
      saving: assignCategoryMutation.isPending,
      onAssign: () => {
        const categoryId = pendingCategoryId === "" ? null : parseInt(pendingCategoryId);
        assignCategoryMutation.mutate({ ids: selection.selectedIds, categoryId });
      },
    },
  };
}

export function AssignCategoryDialog({
  open,
  onOpenChange,
  count,
  stockCategories,
  pendingCategoryId,
  setPendingCategoryId,
  saving,
  onAssign,
}: ReturnType<typeof useAssignCategoryDialog>["dialogProps"]) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="dialog-assign-category">
        <DialogHeader>
          <DialogTitle>Assign Category</DialogTitle>
          <DialogDescription>
            Choose a category to assign to the {count} selected {count === 1 ? "item" : "items"}.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <Label className="mb-2 block">Category</Label>
          <Select value={pendingCategoryId} onValueChange={setPendingCategoryId}>
            <SelectTrigger aria-label="Category" data-testid="select-assign-category">
              <SelectValue placeholder="Select a category..." />
            </SelectTrigger>
            <SelectContent>
              {stockCategories.map((category) => (
                <SelectItem key={category.id} value={category.id.toString()}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel-assign-category">
            Cancel
          </Button>
          <Button
            onClick={onAssign}
            disabled={pendingCategoryId === "" || saving}
            data-testid="button-confirm-assign-category"
          >
            {saving ? "Saving..." : "Assign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
