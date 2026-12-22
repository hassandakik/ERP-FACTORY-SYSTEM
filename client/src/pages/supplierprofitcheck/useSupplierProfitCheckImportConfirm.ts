// Extracted from ./useSupplierProfitCheckItemEditing.ts
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useCallback } from "react";
import { apiRequest } from "@/lib/queryClient";
import { errorMessage, type useSupplierProfitCheckState } from "./useSupplierProfitCheckState";

export function useSupplierProfitCheckImportConfirm({
  importParsed,
  importPreview,
  queryClient,
  setImportPreview,
  setImportedRows,
  setManualAvgPrices,
  setManualPoPrices,
  setNewItemAvgSell,
  setNewItemCode,
  setNewItemDubaiPrice,
  setNewItemGroupId,
  setNewItemName,
  setQtyMap,
  setShowAddItemDialog,
  setShowImportDialog,
  supplierId,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useSupplierProfitCheckState>>,
  | "importParsed"
  | "importPreview"
  | "queryClient"
  | "setImportPreview"
  | "setImportedRows"
  | "setManualAvgPrices"
  | "setManualPoPrices"
  | "setNewItemAvgSell"
  | "setNewItemCode"
  | "setNewItemDubaiPrice"
  | "setNewItemGroupId"
  | "setNewItemName"
  | "setQtyMap"
  | "setShowAddItemDialog"
  | "setShowImportDialog"
  | "supplierId"
  | "toast"
>) {
  const handleConfirmImport = useCallback(() => {
    if (!importPreview) return;
    const newRows = importPreview.rows;
    setImportedRows((previous) => {
      const existingIds = new Set(previous.map((row) => row.stockItemId));
      return [...previous, ...newRows.filter((row) => !existingIds.has(row.stockItemId))];
    });
    const parsedByCode = new Map(importParsed.map((item) => [item.code.toLowerCase(), item]));
    setQtyMap((previous) => {
      const next = { ...previous };
      for (const row of newRows) {
        const item = parsedByCode.get(row.code.toLowerCase());
        if (item?.qty && item.qty > 0 && !next[row.stockItemId]) next[row.stockItemId] = String(item.qty);
      }
      return next;
    });
    setManualPoPrices((previous) => {
      const next = { ...previous };
      for (const row of newRows) {
        const item = parsedByCode.get(row.code.toLowerCase());
        if (item?.costPrice && item.costPrice > 0 && !next[row.stockItemId])
          next[row.stockItemId] = String(item.costPrice);
      }
      return next;
    });
    setManualAvgPrices((previous) => {
      const next = { ...previous };
      for (const row of newRows) {
        const item = parsedByCode.get(row.code.toLowerCase());
        if (item?.sellPrice && item.sellPrice > 0 && !next[row.stockItemId])
          next[row.stockItemId] = String(item.sellPrice);
      }
      return next;
    });
    setShowImportDialog(false);
    setImportPreview(null);
    toast({
      title: "Items imported",
      description: `${newRows.length} item(s) added to the analysis${importPreview.notFound.length > 0 ? ` (${importPreview.notFound.length} code(s) not found)` : ""}`,
    });
  }, [
    importPreview,
    importParsed,
    toast,
    setImportPreview,
    setImportedRows,
    setManualAvgPrices,
    setManualPoPrices,
    setQtyMap,
    setShowImportDialog,
  ]);

  const addItemMutation = useRecordChangeMutation({
    mutationFn: async (payload: {
      code: string;
      name: string;
      supplierId: number;
      stockGroupId?: number;
      dubaiPrice?: number;
      avgSellPrice?: number;
    }) => {
      const response = await apiRequest("POST", "/api/supplier-profit-check/add-stock-item", payload);
      const data = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(data.message ?? "Failed to add item");
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/supplier-profit-check/analyze"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/supplier-profit-check/po-overrides", supplierId] });
      setShowAddItemDialog(false);
      setNewItemCode("");
      setNewItemName("");
      setNewItemGroupId("");
      setNewItemDubaiPrice("");
      setNewItemAvgSell("");
      toast({ title: "Item added", description: "The item is now included in the analysis." });
    },
    onError: (error: unknown) =>
      toast({
        title: "Failed to add item",
        description: errorMessage(error, "Failed to add item"),
        variant: "destructive",
      }),
  });
  return { handleConfirmImport, addItemMutation };
}
