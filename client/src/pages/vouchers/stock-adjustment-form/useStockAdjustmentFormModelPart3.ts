// Extracted from ./useStockAdjustmentFormModel.ts
import { searchAny } from "@shared/searchNormalization";
import { useEffect, useMemo, useRef } from "react";
import type { useStockAdjustmentFormModelPart1 } from "./useStockAdjustmentFormModelPart1";
import type { useStockAdjustmentFormModelPart2 } from "./useStockAdjustmentFormModelPart2";

export function useStockAdjustmentFormModelPart3({
  stockItems,
  locationInventory,
  adjustmentSearchTerm,
  showAdjustmentSidebar,
  adjustmentHighlightedIndex,
}: Pick<ReturnType<typeof useStockAdjustmentFormModelPart1>, "stockItems"> &
  Pick<
    ReturnType<typeof useStockAdjustmentFormModelPart2>,
    "locationInventory" | "adjustmentSearchTerm" | "showAdjustmentSidebar" | "adjustmentHighlightedIndex"
  >) {
  const adjustmentFocusIdRef = useRef(0);
  const adjustmentSidebarRef = useRef<HTMLDivElement>(null);

  const adjustmentItemsWithInventory = useMemo(() => {
    if (!stockItems.length) return [];
    return stockItems
      .map((item) => {
        const inv = locationInventory.find((i) => i.stockItemId === item.id);
        return {
          stockItemId: item.id,
          stockItemCode: item.code,
          stockItemName: item.name,
          quantity: inv?.quantity || "0",
          averageRate: inv?.averageRate || "0",
        };
      })
      .sort((a, b) => a.stockItemName.localeCompare(b.stockItemName));
  }, [stockItems, locationInventory]);

  const filteredAdjustmentItems = useMemo(() => {
    if (!adjustmentSearchTerm.trim()) return adjustmentItemsWithInventory;
    return adjustmentItemsWithInventory.filter((item) =>
      searchAny(adjustmentSearchTerm, item.stockItemName, item.stockItemCode)
    );
  }, [adjustmentItemsWithInventory, adjustmentSearchTerm]);

  useEffect(() => {
    if (showAdjustmentSidebar && adjustmentSidebarRef.current) {
      const container = adjustmentSidebarRef.current;
      const highlighted = container.querySelector(`[data-adjustment-idx="${adjustmentHighlightedIndex}"]`);
      if (highlighted) highlighted.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [adjustmentHighlightedIndex, showAdjustmentSidebar]);
  return { adjustmentFocusIdRef, adjustmentSidebarRef, adjustmentItemsWithInventory, filteredAdjustmentItems };
}
