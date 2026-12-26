import { useSaveAction } from "@/hooks/use-save-action";
import { stockItemEditPayload } from "@/lib/stockItemEditPayload";
import { missingStockItemText } from "@/lib/stockItemRequiredText";
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";

import type { StockItemDetailsDialogProps } from "./types";
import { useStockItemDetailsEditState } from "./useStockItemDetailsEditState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";

export function useStockItemDetailsDialog({
  open,
  onOpenChange,
  stockItemId,
  stockItemName,
}: StockItemDetailsDialogProps) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const stockItemDetailsEditState = useStockItemDetailsEditState(stockItemId, open);
  const {
    toast,
    navigate,
    isEditingDetails,
    setIsEditingDetails,
    editedCode,
    setEditedCode,
    editedName,
    setEditedName,
    editedBarcode,
    setEditedBarcode,
    editedUom,
    setEditedUom,
    editedStockGroupId,
    setEditedStockGroupId,
    editedGradeId,
    setEditedGradeId,
    editedCategoryId,
    setEditedCategoryId,
    editedSellingPrice,
    setEditedSellingPrice,
    newAliasCode,
    setNewAliasCode,
    newAliasDescription,
    setNewAliasDescription,
    newLocationId,
    setNewLocationId,
    newLocationPrice,
    setNewLocationPrice,
    editingLocationPriceId,
    setEditingLocationPriceId,
    stockItem,
    loadingItem,
    stockGroups,
    stockGrades,
    stockCategories,
    transactions,
    loadingTransactions,
    codeAliases,
    loadingAliases,
    locations,
    locationPrices,
    loadingLocationPrices,
    updateItemMutation,
    createAliasMutation,
    deleteAliasMutation,
  } = stockItemDetailsEditState;

  const upsertLocationPriceMutation = useSaveAction({
    mutationFn: async (data: { locationId: number; sellingPrice: string }) => {
      return apiRequest("POST", `/api/stock-items/${stockItemId}/location-prices`, data);
    },
    invalidate: [[`/api/stock-items/${stockItemId}/location-prices`]],
    success: {
      title: t("stock-items.saved"),
      description: t("stock-items.locationPriceSavedSuccessfully"),
    },
    onSaved: () => {
      setNewLocationId("");
      setNewLocationPrice("");
      setEditingLocationPriceId(null);
    },
    errorTitle: t("stock-items.failed"),
    errorFallback: t("stock-items.failedToSaveLocation"),
  });

  const deleteLocationPriceMutation = useSaveAction({
    mutationFn: async (priceId: number) => {
      await apiRequest("DELETE", `/api/stock-item-location-prices/${priceId}`);
    },
    invalidate: [[`/api/stock-items/${stockItemId}/location-prices`]],
    success: {
      title: t("stock-items.deleted"),
      description: t("stock-items.locationPriceDeletedSuccessful"),
    },
    errorTitle: t("stock-items.deletionFailed"),
    errorFallback: t("stock-items.failedToDeleteLocation"),
  });

  const handleEditDetails = () => {
    if (!stockItem) return;
    setEditedCode(stockItem.code);
    setEditedName(stockItem.name);
    setEditedBarcode(stockItem.barcode || "");
    setEditedUom(stockItem.uom);
    setEditedStockGroupId(stockItem.stockGroupId);
    setEditedGradeId(stockItem.gradeId ?? null);
    setEditedCategoryId(stockItem.categoryId ?? null);
    setEditedSellingPrice(stockItem.sellingPrice || "0");
    setIsEditingDetails(true);
  };

  const handleSaveDetails = () => {
    const description = missingStockItemText(editedCode, editedName, editedUom);
    if (description) {
      toast({ title: stockItemsText("stock-items.validationError"), description, variant: "destructive" });
      return;
    }
    if (!stockItem) return;
    updateItemMutation.mutate(
      stockItemEditPayload(stockItem, {
        code: editedCode.trim(),
        name: editedName.trim(),
        barcode: editedBarcode?.trim() || null,
        uom: editedUom.trim(),
        stockGroupId: editedStockGroupId,
        gradeId: editedGradeId,
        categoryId: editedCategoryId,
        sellingPrice: editedSellingPrice || "0",
      })
    );
  };

  const handleAddAlias = () => {
    if (!newAliasCode || newAliasCode.trim() === "") {
      toast({
        title: stockItemsText("stock-items.validationError"),
        description: stockItemsText("stock-items.aliasCodeIsRequired"),
        variant: "destructive",
      });
      return;
    }

    createAliasMutation.mutate({
      aliasCode: newAliasCode.trim(),
      description: newAliasDescription.trim() || undefined,
    });
  };

  const [pendingDelete, setPendingDelete] = useState<(() => void) | null>(null);

  const handleDeleteAlias = (aliasId: number) => {
    setPendingDelete(() => () => deleteAliasMutation.mutate(aliasId));
  };

  return {
    open,
    onOpenChange,
    stockItemName,
    toast,
    navigate,
    isEditingDetails,
    setIsEditingDetails,
    editedCode,
    setEditedCode,
    editedName,
    setEditedName,
    editedUom,
    setEditedUom,
    editedStockGroupId,
    setEditedStockGroupId,
    editedCategoryId,
    setEditedCategoryId,
    newAliasCode,
    setNewAliasCode,
    newAliasDescription,
    setNewAliasDescription,
    newLocationId,
    setNewLocationId,
    newLocationPrice,
    setNewLocationPrice,
    editingLocationPriceId,
    setEditingLocationPriceId,
    stockItem,
    loadingItem,
    stockGroups,
    stockGrades,
    stockCategories,
    transactions,
    loadingTransactions,
    codeAliases,
    loadingAliases,
    locations,
    locationPrices,
    loadingLocationPrices,
    updateItemMutation,
    createAliasMutation,
    deleteAliasMutation,
    upsertLocationPriceMutation,
    deleteLocationPriceMutation,
    handleEditDetails,
    handleSaveDetails,
    handleAddAlias,
    pendingDelete,
    setPendingDelete,
    handleDeleteAlias,
  };
}
