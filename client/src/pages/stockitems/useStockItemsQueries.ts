// Extracted from ./useStockItemsPageState.ts
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Location, StockCategory, StockGrade, StockGroup, StockItem } from "./types";
import type { useStockItemsUiState } from "./useStockItemsUiState";
import { API } from "@/lib/api/endpoints";

export function useStockItemsQueries({
  pagedData,
  setSelectedIds,
  toast,
  setAdjustDialogOpen,
  setAdjustStockItemId,
  setAdjustLocationId,
  setAdjustQuantity,
  setAdjustType,
  setAssignCategoryDialogOpen,
  setPendingCategoryId,
  setNewGradeName,
  setEditingGradeId,
  setEditingGradeName,
}: Pick<
  ReturnType<typeof useStockItemsUiState>,
  | "pagedData"
  | "setSelectedIds"
  | "toast"
  | "setAdjustDialogOpen"
  | "setAdjustStockItemId"
  | "setAdjustLocationId"
  | "setAdjustQuantity"
  | "setAdjustType"
  | "setAssignCategoryDialogOpen"
  | "setPendingCategoryId"
  | "setNewGradeName"
  | "setEditingGradeId"
  | "setEditingGradeName"
>) {
  const displayItems: StockItem[] = pagedData?.data ?? [];
  const totalItems = pagedData?.total ?? 0;
  const totalPages = pagedData?.totalPages ?? 1;

  const { data: allStockItems = [], refetch: refetchAllItems } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.list.path],
    enabled: false,
    staleTime: 5 * 60 * 1000,
  });

  const { data: stockGroups = [] } = useQuery<StockGroup[]>({ queryKey: [API.stockGroups.list.path] });
  const { data: stockGrades = [] } = useQuery<StockGrade[]>({ queryKey: ["/api/stock-grades"] });
  const { data: stockCategories = [] } = useQuery<StockCategory[]>({ queryKey: ["/api/stock-categories"] });
  const { data: locations = [] } = useQuery<Location[]>({ queryKey: [API.locations.list.path] });
  const { data: allAliasesRaw = [] } = useQuery<{ stockItemId: number; aliasCode: string }[]>({
    queryKey: ["/api/stock-items/all-code-aliases"],
    queryFn: async () => {
      const res = await fetch("/api/stock-items/all-code-aliases", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 60 * 1000,
  });

  const aliasMap = new Map<number, string[]>();
  for (const alias of allAliasesRaw) {
    if (!aliasMap.has(alias.stockItemId)) aliasMap.set(alias.stockItemId, []);
    aliasMap.get(alias.stockItemId)!.push(alias.aliasCode);
  }

  const activeCount = displayItems.filter((item) => item.active).length;
  const inactiveCount = displayItems.filter((item) => !item.active).length;

  const deleteMutation = useMutation({
    mutationFn: async (ids: number[]) => apiRequest("POST", "/api/stock-items/bulk-delete", { ids }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      setSelectedIds([]);
      toast({ title: "Deleted", description: "Stock items deleted successfully" });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Delete failed",
        description: error.message || "Failed to delete stock items",
        variant: "destructive",
      });
    },
  });

  const adjustStockMutation = useMutation({
    mutationFn: async (data: { stockItemId: number; locationId: number; quantity: number; type: "add" | "subtract" }) =>
      apiRequest("POST", "/api/inventory/quick-adjust", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      setAdjustDialogOpen(false);
      setAdjustStockItemId("");
      setAdjustLocationId("");
      setAdjustQuantity("");
      setAdjustType("add");
      toast({ title: "Updated", description: "Stock adjusted successfully" });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({ title: "Update failed", description: error.message || "Failed to adjust stock", variant: "destructive" });
    },
  });

  const assignCategoryMutation = useMutation({
    mutationFn: async ({ ids, categoryId }: { ids: number[]; categoryId: number | null }) =>
      apiRequest("POST", "/api/stock-items/bulk-assign-category", { ids, categoryId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      setSelectedIds([]);
      setAssignCategoryDialogOpen(false);
      setPendingCategoryId("");
      toast({ title: "Updated", description: "Category assigned successfully" });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Update failed",
        description: error.message || "Failed to assign category",
        variant: "destructive",
      });
    },
  });

  const createGradeMutation = useMutation({
    mutationFn: async (name: string) => apiRequest("POST", "/api/stock-grades", { name }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/stock-grades"] });
      setNewGradeName("");
      toast({ title: "Grade created" });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });

  const updateGradeMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) =>
      apiRequest("PATCH", `/api/stock-grades/${id}`, { name }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/stock-grades"] });
      setEditingGradeId(null);
      setEditingGradeName("");
      toast({ title: "Grade updated" });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    },
  });

  const deleteGradeMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/stock-grades/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/stock-grades"] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      toast({ title: "Grade deleted" });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    },
  });
  return {
    displayItems,
    totalItems,
    totalPages,
    allStockItems,
    refetchAllItems,
    stockGroups,
    stockGrades,
    stockCategories,
    locations,
    aliasMap,
    activeCount,
    inactiveCount,
    deleteMutation,
    adjustStockMutation,
    assignCategoryMutation,
    createGradeMutation,
    updateGradeMutation,
    deleteGradeMutation,
  };
}
