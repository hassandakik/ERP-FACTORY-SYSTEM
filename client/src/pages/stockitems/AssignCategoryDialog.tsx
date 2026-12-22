// The two dialog forms of the Stock Items page: assign a category to the checked items, and
// adjust stock by hand. Each hook owns its dialog state and request; the adjust hook also owns
// the full item list it offers (read when the dialog is opened).
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { requiredChoice } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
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

const categorySchema = z.object({ categoryId: requiredChoice() });

export function AssignCategoryDialog({
  open,
  onOpenChange,
  count,
  stockCategories,
  setPendingCategoryId,
  saving,
  onAssign,
}: ReturnType<typeof useAssignCategoryDialog>["dialogProps"]) {
  const form = useFormDialogForm(categorySchema, { categoryId: "" });
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title="Assign Category"
      description={
        <>
          Choose a category to assign to the {count} selected {count === 1 ? "item" : "items"}.
        </>
      }
      resetValues={{ categoryId: "" }}
      onSubmit={onAssign}
      pending={saving}
      submitLabel="Assign"
      pendingLabel="Saving..."
      otherErrors="caller"
      contentTestId="dialog-assign-category"
      cancelTestId="button-cancel-assign-category"
      submitTestId="button-confirm-assign-category"
    >
      <FormSelectField
        control={form.control}
        name="categoryId"
        label="Category"
        placeholder="Select a category..."
        testId="select-assign-category"
        onValueChange={setPendingCategoryId}
        options={stockCategories.map((category) => ({ value: category.id.toString(), label: category.name }))}
      />
    </FormDialog>
  );
}
