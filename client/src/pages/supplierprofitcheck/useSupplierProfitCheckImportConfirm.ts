import type { AnalysisRow } from "./types";
import type { ImportPreview } from "./useSupplierProfitCheckInputs";
// Extracted from ./useSupplierProfitCheckItemEditing.ts
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useCallback } from "react";
import { apiRequest } from "@/lib/queryClient";
import { errorMessage, type useSupplierProfitCheckState } from "./useSupplierProfitCheckState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog, supplierprofitcheckText } from "@/i18n/catalog/supplierprofitcheck";

/** How many items were added, and which codes were unknown. */
const itemsImportedMessage = (newRows: AnalysisRow[], importPreview: ImportPreview) => ({
  title: supplierprofitcheckText("supplierprofitcheck.itemsImported"),
  description: supplierprofitcheckText("supplierprofitcheck.itemSAddedTo", {
    count: String(newRows.length),
    value: String(
      importPreview.notFound.length > 0
        ? ` ${supplierprofitcheckText("supplierprofitcheck.codeSNotFound2", { count: String(importPreview.notFound.length) })}`
        : ""
    ),
  }),
});

export function useSupplierProfitCheckImportConfirm({
  importParsed,
  importPreview,
  queryClient,
  setImportPreview,
  setImportedRows,
  setManualAvgPrices,
  setManualPoPrices,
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
  | "setQtyMap"
  | "setShowAddItemDialog"
  | "setShowImportDialog"
  | "supplierId"
  | "toast"
>) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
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
    toast(itemsImportedMessage(newRows, importPreview));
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
      if (!response.ok) throw new Error(data.message ?? supplierprofitcheckText("supplierprofitcheck.failedToAddItem"));
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/supplier-profit-check/analyze"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/supplier-profit-check/po-overrides", supplierId] });
      setShowAddItemDialog(false);
      toast({ title: t("supplierprofitcheck.itemAdded"), description: t("supplierprofitcheck.theItemIsNow") });
    },
    onError: (error: unknown) =>
      toast({
        title: t("supplierprofitcheck.failedToAddItem"),
        description: errorMessage(error, t("supplierprofitcheck.failedToAddItem")),
        variant: "destructive",
      }),
  });
  return { handleConfirmImport, addItemMutation };
}
