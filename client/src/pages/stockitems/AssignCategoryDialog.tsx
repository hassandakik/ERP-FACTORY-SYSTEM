// The two dialog forms of the Stock Items page: assign a category to the checked items, and
// adjust stock by hand. Each hook owns its dialog state and request; the adjust hook also owns
// the full item list it offers (read when the dialog is opened).
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { FormSelectField } from "@/components/form-dialog/FormDialogFields";
import { STOCK_ITEMS_PATHS } from "@/lib/api/stockItemsReads";
import { apiRequest } from "@/lib/queryClient";
import type { StockCategory } from "./types";
import type { StockItemSelection } from "./stockItemsFeatureTypes";
import { invalidateStockItemLists } from "./DeleteStockItemsDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
export function useAssignCategoryDialog(selection: StockItemSelection, stockCategories: StockCategory[]) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const form = useFormDialogForm(categorySchema, { categoryId: "" });
  const [open, setOpen] = useState(false);

  const assignCategoryMutation = useSaveAction({
    mutationFn: async ({ ids, categoryId }: { ids: number[]; categoryId: number | null }) =>
      apiRequest("POST", STOCK_ITEMS_PATHS.bulkAssignCategory, { ids, categoryId }),
    success: { title: t("stock-items.updated"), description: t("stock-items.categoryAssignedSuccessfully") },
    onSaved: () => {
      invalidateStockItemLists();
      selection.clear();
      form.reset({ categoryId: "" });
      setOpen(false);
    },
    errorTitle: t("stock-items.updateFailed2"),
    errorFallback: t("stock-items.failedToAssignCategory"),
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
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("stock-items.assignCategory")}
      description={<>{tNode("stock-items.chooseACategoryTo", { count: Number(count), count2: count })}</>}
      form={form}
      resetValues={{ categoryId: "" }}
      pending={saving}
      confirmDiscard={false}
      onSubmit={onAssign}
      otherErrors="caller"
      submit={{
        label: t("stock-items.assign"),
        pendingLabel: t("stock-items.saving2"),
        testId: "button-confirm-assign-category",
      }}
      contentTestId="dialog-assign-category"
      cancel={{ testId: "button-cancel-assign-category" }}
    >
      <FormSelectField
        control={form.control}
        name="categoryId"
        label={t("stock-items.category")}
        testId="select-assign-category"
        options={stockCategories.map((category) => ({ value: String(category.id), label: category.name }))}
        placeholder={t("stock-items.selectACategory")}
      />
    </FormDialog>
  );
}
