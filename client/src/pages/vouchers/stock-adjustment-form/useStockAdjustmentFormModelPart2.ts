// Extracted from ./useStockAdjustmentFormModel.ts
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { useStockAdjustmentFormModelPart1 } from "./useStockAdjustmentFormModelPart1";

interface LocationInventoryRow {
  stockItemId: number;
  quantity?: string | null;
  averageRate?: string | null;
}

export function useStockAdjustmentFormModelPart2({
  stockAdjustmentForm,
}: Pick<ReturnType<typeof useStockAdjustmentFormModelPart1>, "stockAdjustmentForm">) {
  const adjustmentEntries = stockAdjustmentForm.watch("entries") || [];
  const adjustmentLocationId = stockAdjustmentForm.watch("locationId") || 0;

  const consumptionTotal = adjustmentEntries
    .filter((e) => e.type === "CONSUME")
    .reduce((sum, e) => sum + parseFloat(e.quantity || "0") * parseFloat(e.rate || "0"), 0);
  const productionTotal = adjustmentEntries
    .filter((e) => e.type === "PRODUCE")
    .reduce((sum, e) => sum + parseFloat(e.quantity || "0") * parseFloat(e.rate || "0"), 0);
  const currentHasConsumption = adjustmentEntries.some((e) => e.type === "CONSUME");
  const currentHasProduction = adjustmentEntries.some((e) => e.type === "PRODUCE");
  const currentAdjustmentType =
    currentHasConsumption && currentHasProduction ? "Mixed" : currentHasProduction ? "Production" : "Consumption";
  const displayAdjustmentTotal =
    currentAdjustmentType === "Mixed" ? productionTotal - consumptionTotal : consumptionTotal + productionTotal;

  const { data: locationInventory = [] } = useQuery<LocationInventoryRow[]>({
    queryKey: ["/api/adjustment-location-inventory", adjustmentLocationId],
    enabled: adjustmentLocationId > 0,
    queryFn: async () => {
      const response = await fetch(`/api/locations/${adjustmentLocationId}/inventory`);
      if (!response.ok) throw new Error("Failed to fetch inventory");
      return response.json();
    },
  });

  const [adjustmentSearchTerm, setAdjustmentSearchTerm] = useState("");
  const [adjustmentHighlightedIndex, setAdjustmentHighlightedIndex] = useState(0);
  const [activeAdjustmentRow, setActiveAdjustmentRow] = useState<number | null>(null);
  const [showAdjustmentSidebar, setShowAdjustmentSidebar] = useState(false);
  return {
    adjustmentEntries,
    adjustmentLocationId,
    consumptionTotal,
    productionTotal,
    displayAdjustmentTotal,
    locationInventory,
    adjustmentSearchTerm,
    setAdjustmentSearchTerm,
    adjustmentHighlightedIndex,
    setAdjustmentHighlightedIndex,
    activeAdjustmentRow,
    setActiveAdjustmentRow,
    showAdjustmentSidebar,
    setShowAdjustmentSidebar,
  };
}
