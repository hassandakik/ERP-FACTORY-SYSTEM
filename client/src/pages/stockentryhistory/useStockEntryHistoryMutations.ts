import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { stockItemsText } from "@/i18n/catalog/stock-items";

interface StockEntryHistoryMutationsInput {
  setEditingDateKey: (key: string | null) => void;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function useStockEntryHistoryMutations({ setEditingDateKey }: StockEntryHistoryMutationsInput) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const updateDateMutation = useMutation({
    mutationFn: async ({ ids, stockEntryDate }: { ids: number[]; stockEntryDate: string }) => {
      const response = await apiRequest("PATCH", "/api/factory/bales/bulk-date", { ids, stockEntryDate });
      return response.json();
    },
    onSuccess: (_, variables) => {
      toast({
        title: stockItemsText("stock-items.dateUpdated"),
        description: stockItemsText("stock-items.updatedDateForBale", { count: String(variables.ids.length) }),
      });
      setEditingDateKey(null);
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/stock-entry-history"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/stock-entry-history/group"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-value-report"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bale-stock-list"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
    },
    onError: (error: unknown) => {
      toast({
        title: stockItemsText("stock-items.updateFailed2"),
        description: errorMessage(error, stockItemsText("stock-items.updateFailed2")),
        variant: "destructive",
      });
    },
  });

  const bulkAssignMutation = useMutation({
    mutationFn: async ({ baleIds, workerId }: { baleIds: number[]; workerId: number }) => {
      const response = await apiRequest("PATCH", "/api/factory/bales/bulk-assign-worker", { baleIds, workerId });
      return response.json();
    },
    onSuccess: (_, variables) => {
      toast({
        title: stockItemsText("stock-items.workerAssigned"),
        description: stockItemsText("stock-items.workerUpdatedForBale", { count: String(variables.baleIds.length) }),
      });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/stock-entry-history"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/stock-entry-history/group"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-value-report"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
    },
    onError: (error: unknown) => {
      toast({
        title: stockItemsText("stock-items.assignmentFailed"),
        description: errorMessage(error, stockItemsText("stock-items.assignmentFailed")),
        variant: "destructive",
      });
    },
  });

  return { updateDateMutation, bulkAssignMutation };
}
