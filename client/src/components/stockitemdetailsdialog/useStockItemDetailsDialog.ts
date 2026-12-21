import { stockItemEditPayload } from "@/lib/stockItemEditPayload";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";

import type { StockItemDetailsDialogProps, Transaction } from "./types";
import { useStockItemDetailsEditState, type TransactionUpdates } from "./useStockItemDetailsEditState";

export function useStockItemDetailsDialog({
  open,
  onOpenChange,
  stockItemId,
  stockItemName,
}: StockItemDetailsDialogProps) {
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
    editingTransaction,
    setEditingTransaction,
    editedStockItemId,
    setEditedStockItemId,
    editedQuantity,
    setEditedQuantity,
    editedRate,
    setEditedRate,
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
    allStockItems,
    transactions,
    loadingTransactions,
    codeAliases,
    loadingAliases,
    locations,
    locationPrices,
    loadingLocationPrices,
    updateItemMutation,
    updateTransactionMutation,
    createAliasMutation,
    deleteAliasMutation,
  } = stockItemDetailsEditState;

  const upsertLocationPriceMutation = useMutation({
    mutationFn: async (data: { locationId: number; sellingPrice: string }) => {
      return apiRequest("POST", `/api/stock-items/${stockItemId}/location-prices`, data);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/stock-items/${stockItemId}/location-prices`] });
      setNewLocationId("");
      setNewLocationPrice("");
      setEditingLocationPriceId(null);
      toast({
        title: "Saved",
        description: "Location price saved successfully",
      });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Failed",
        description: error.message || "Failed to save location price",
        variant: "destructive",
      });
    },
  });

  const deleteLocationPriceMutation = useMutation({
    mutationFn: async (priceId: number) => {
      await apiRequest("DELETE", `/api/stock-item-location-prices/${priceId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/stock-items/${stockItemId}/location-prices`] });
      toast({
        title: "Deleted",
        description: "Location price deleted successfully",
      });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Deletion Failed",
        description: error.message || "Failed to delete location price",
        variant: "destructive",
      });
    },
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
    if (!editedCode || editedCode.trim() === "") {
      toast({ title: "Validation Error", description: "Code is required", variant: "destructive" });
      return;
    }
    if (!editedName || editedName.trim() === "") {
      toast({ title: "Validation Error", description: "Name is required", variant: "destructive" });
      return;
    }
    if (!editedUom || editedUom.trim() === "") {
      toast({ title: "Validation Error", description: "Unit of measure is required", variant: "destructive" });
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

  const handleEditTransaction = (transaction: Transaction) => {
    setEditingTransaction(transaction.id);
    setEditedStockItemId(transaction.stockItemId);
    setEditedQuantity(transaction.quantity);
    setEditedRate(transaction.rate);
  };

  const handleSaveTransaction = (transaction: Transaction) => {
    if (!editedStockItemId) {
      toast({ title: "Validation Error", description: "Stock item is required", variant: "destructive" });
      return;
    }
    if (!editedQuantity || editedQuantity.trim() === "" || isNaN(parseFloat(editedQuantity))) {
      toast({ title: "Validation Error", description: "Valid quantity is required", variant: "destructive" });
      return;
    }
    if (!editedRate || editedRate.trim() === "" || isNaN(parseFloat(editedRate))) {
      toast({ title: "Validation Error", description: "Valid rate is required", variant: "destructive" });
      return;
    }

    const updates: TransactionUpdates = {};
    if (editedStockItemId !== transaction.stockItemId) updates.stockItemId = editedStockItemId;
    if (editedQuantity !== transaction.quantity) updates.quantity = editedQuantity;
    if (editedRate !== transaction.rate) updates.rate = editedRate;

    updateTransactionMutation.mutate({ id: transaction.id, type: transaction.type, updates });
  };

  const handleCancelTransactionEdit = () => {
    setEditingTransaction(null);
    setEditedStockItemId(null);
    setEditedQuantity("");
    setEditedRate("");
  };

  const handleAddAlias = () => {
    if (!newAliasCode || newAliasCode.trim() === "") {
      toast({ title: "Validation Error", description: "Alias code is required", variant: "destructive" });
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
    editingTransaction,
    editedStockItemId,
    setEditedStockItemId,
    editedQuantity,
    setEditedQuantity,
    editedRate,
    setEditedRate,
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
    allStockItems,
    transactions,
    loadingTransactions,
    codeAliases,
    loadingAliases,
    locations,
    locationPrices,
    loadingLocationPrices,
    updateItemMutation,
    updateTransactionMutation,
    createAliasMutation,
    deleteAliasMutation,
    upsertLocationPriceMutation,
    deleteLocationPriceMutation,
    handleEditDetails,
    handleSaveDetails,
    handleEditTransaction,
    handleSaveTransaction,
    handleCancelTransactionEdit,
    handleAddAlias,
    pendingDelete,
    setPendingDelete,
    handleDeleteAlias,
  };
}
