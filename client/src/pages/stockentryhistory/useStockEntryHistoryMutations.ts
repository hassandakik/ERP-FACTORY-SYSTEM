import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { stockItemsText } from "@/i18n/catalog/stock-items";

interface StockEntryHistoryMutationsInput {
  setEditingDateKey: (key: string | null) => void;
}

export function useStockEntryHistoryMutations({ setEditingDateKey }: StockEntryHistoryMutationsInput) {
  const updateDateMutation = useSaveAction({
    mutationFn: async ({ ids, stockEntryDate }: { ids: number[]; stockEntryDate: string }) => {
      const response = await apiRequest("PATCH", "/api/factory/bales/bulk-date", { ids, stockEntryDate });
      return response.json();
    },
    invalidate: [
      ["/api/factory/bales/stock-entry-history"],
      ["/api/factory/bales/stock-entry-history/group"],
      ["/api/factory/production-value-report"],
      [API.factory.daybook.path],
      [API.factory.bales.path],
      ["/api/factory/bale-stock-list"],
      ["/api/factory/stock-entry/in-stock"],
    ],
    success: (_, variables) => ({
      title: stockItemsText("stock-items.dateUpdated"),
      description: stockItemsText("stock-items.updatedDateForBale", { count: String(variables.ids.length) }),
    }),
    onSaved: () => {
      setEditingDateKey(null);
    },
    errorTitle: stockItemsText("stock-items.updateFailed2"),
    errorFallback: stockItemsText("stock-items.updateFailed2"),
  });

  const bulkAssignMutation = useSaveAction({
    mutationFn: async ({ baleIds, workerId }: { baleIds: number[]; workerId: number }) => {
      const response = await apiRequest("PATCH", "/api/factory/bales/bulk-assign-worker", { baleIds, workerId });
      return response.json();
    },
    invalidate: [
      ["/api/factory/bales/stock-entry-history"],
      ["/api/factory/bales/stock-entry-history/group"],
      ["/api/factory/production-value-report"],
      [API.factory.daybook.path],
    ],
    success: (_, variables) => ({
      title: stockItemsText("stock-items.workerAssigned"),
      description: stockItemsText("stock-items.workerUpdatedForBale", { count: String(variables.baleIds.length) }),
    }),
    errorTitle: stockItemsText("stock-items.assignmentFailed"),
    errorFallback: stockItemsText("stock-items.assignmentFailed"),
  });

  return { updateDateMutation, bulkAssignMutation };
}
