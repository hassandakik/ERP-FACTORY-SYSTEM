import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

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
      toast({ title: "Date updated", description: `Updated date for ${variables.ids.length} bale(s).` });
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
      toast({ title: "Update failed", description: errorMessage(error, "Update failed"), variant: "destructive" });
    },
  });

  const bulkAssignMutation = useMutation({
    mutationFn: async ({ baleIds, workerId }: { baleIds: number[]; workerId: number }) => {
      const response = await apiRequest("PATCH", "/api/factory/bales/bulk-assign-worker", { baleIds, workerId });
      return response.json();
    },
    onSuccess: (_, variables) => {
      toast({ title: "Worker assigned", description: `Worker updated for ${variables.baleIds.length} bale(s).` });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/stock-entry-history"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/stock-entry-history/group"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/production-value-report"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
    },
    onError: (error: unknown) => {
      toast({
        title: "Assignment failed",
        description: errorMessage(error, "Assignment failed"),
        variant: "destructive",
      });
    },
  });

  return { updateDateMutation, bulkAssignMutation };
}
