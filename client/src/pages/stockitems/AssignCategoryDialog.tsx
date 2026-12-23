// The two dialog forms of the Stock Items page: assign a category to the checked items, and
// adjust stock by hand. Each hook owns its dialog state and request; the adjust hook also owns
// the full item list it offers (read when the dialog is opened).
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { useToast } from "@/hooks/use-toast";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest } from "@/lib/queryClient";
import type { StockCategory } from "./types";
import type { StockItemSelection } from "./stockItemsFeatureTypes";
import { invalidateStockItemLists } from "./DeleteStockItemsDialog";
export function useAssignCategoryDialog(selection: StockItemSelection, stockCategories: StockCategory[]) {
  const { toast } = useToast();
  const form = useFormDialogForm(categorySchema, { categoryId: "" });
  const [open, setOpen] = useState(false);

  const assignCategoryMutation = useMutation({
    mutationFn: async ({ ids, categoryId }: { ids: number[]; categoryId: number | null }) =>
      apiRequest("POST", STOCK_ITEMS_PATHS.bulkAssignCategory, { ids, categoryId }),
    onSuccess: () => {
      invalidateStockItemLists();
      selection.clear();
      form.reset({ categoryId: "" });
      setOpen(false);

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
      form.reset({ categoryId: "" });
      setOpen(true);
    },
    dialogProps: {
      open,
      onOpenChange: setOpen,
      count: selection.selectedIds.length,
      stockCategories,
      saving: assignCategoryMutation.isPending,
      form,
      pendingCategoryId: form.watch("categoryId"),
      setPendingCategoryId: (id: string) => form.setValue("categoryId", id, { shouldValidate: true }),
      onAssign: () => {
        const id = form.getValues("categoryId");
        if (!id) return;
        assignCategoryMutation.mutate({ ids: selection.selectedIds, categoryId: Number(id) });
      },
    },
  };
}
const categorySchema = z.object({ categoryId: requiredText() });
export function AssignCategoryDialog({
  open,
  onOpenChange,
  count,
  stockCategories,
  saving,
  form,
  onAssign,
}: ReturnType<typeof useAssignCategoryDialog>["dialogProps"]) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Assign Category"
      description={
        <>
          Choose a category to assign to the {count} selected {count === 1 ? "item" : "items"}.
        </>
      }
      form={form}
      resetValues={{ categoryId: "" }}
      pending={saving}
      confirmDiscard={false}
      onSubmit={onAssign}
      otherErrors="caller"
      submitLabel="Assign"
      pendingLabel="Saving..."
      contentTestId="dialog-assign-category"
      cancelTestId="button-cancel-assign-category"
      submitTestId="button-confirm-assign-category"
    >
      <FormSelectField
        control={form.control}
        name="categoryId"
        label="Category"
        testId="select-assign-category"
        options={stockCategories.map((category) => ({ value: String(category.id), label: category.name }))}
        placeholder="Select a category..."
      />
    </FormDialog>
  );
}
