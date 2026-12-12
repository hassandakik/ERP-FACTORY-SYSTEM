// Extracted from ./useStockItemDetailsDialog.ts
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { Location as LocationType } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type {
  CodeAlias,
  StockCategory,
  StockGrade,
  StockGroup,
  StockItem,
  StockItemDetailsDialogProps,
  Transaction,
} from "./types";
import { API } from "@/lib/api/endpoints";

interface LocationPrice {
  id: number;
  locationId: number;
  locationName: string;
  sellingPrice: string;
}

export type TransactionUpdates = Partial<Pick<Transaction, "stockItemId" | "quantity" | "rate">>;

export function useStockItemDetailsEditState(
  stockItemId: StockItemDetailsDialogProps["stockItemId"],
  open: StockItemDetailsDialogProps["open"]
) {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [editedCode, setEditedCode] = useState("");
  const [editedName, setEditedName] = useState("");
  const [editedBarcode, setEditedBarcode] = useState("");
  const [editedUom, setEditedUom] = useState("");
  const [editedStockGroupId, setEditedStockGroupId] = useState<number | null>(null);
  const [editedGradeId, setEditedGradeId] = useState<number | null>(null);
  const [editedCategoryId, setEditedCategoryId] = useState<number | null>(null);
  const [editedSellingPrice, setEditedSellingPrice] = useState("");

  const [editingTransaction, setEditingTransaction] = useState<number | null>(null);
  const [editedStockItemId, setEditedStockItemId] = useState<number | null>(null);
  const [editedQuantity, setEditedQuantity] = useState("");
  const [editedRate, setEditedRate] = useState("");

  const [newAliasCode, setNewAliasCode] = useState("");
  const [newAliasDescription, setNewAliasDescription] = useState("");

  const [newLocationId, setNewLocationId] = useState("");
  const [newLocationPrice, setNewLocationPrice] = useState("");
  const [editingLocationPriceId, setEditingLocationPriceId] = useState<number | null>(null);

  const { data: stockItem, isLoading: loadingItem } = useQuery<StockItem>({
    queryKey: [`/api/stock-items/${stockItemId}`],
    enabled: open,
  });

  const { data: stockGroups = [] } = useQuery<StockGroup[]>({
    queryKey: [API.stockGroups.list.path],
    enabled: open,
  });

  const { data: stockGrades = [] } = useQuery<StockGrade[]>({
    queryKey: ["/api/stock-grades", { includeInactive: true }],
    queryFn: async () => {
      const res = await fetch("/api/stock-grades?includeInactive=true", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load grades");
      return res.json();
    },
    enabled: open,
  });

  const { data: stockCategories = [] } = useQuery<StockCategory[]>({
    queryKey: ["/api/stock-categories", { includeInactive: true }],
    queryFn: async () => {
      const res = await fetch("/api/stock-categories?includeInactive=true", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load categories");
      return res.json();
    },
    enabled: open,
  });

  const { data: allStockItems = [] } = useQuery<StockItem[]>({
    queryKey: [API.stockItems.light.path],
    enabled: open && editingTransaction !== null,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  const { data: transactions = [], isLoading: loadingTransactions } = useQuery<Transaction[]>({
    queryKey: [`/api/stock-items/${stockItemId}/voucher-history`],
    enabled: open,
  });

  const { data: codeAliases = [], isLoading: loadingAliases } = useQuery<CodeAlias[]>({
    queryKey: [`/api/stock-items/${stockItemId}/code-aliases`],
    enabled: open,
  });

  const { data: locations = [] } = useQuery<LocationType[]>({
    queryKey: [API.locations.list.path],
    enabled: open,
  });

  const { data: locationPrices = [], isLoading: loadingLocationPrices } = useQuery<LocationPrice[]>({
    queryKey: [`/api/stock-items/${stockItemId}/location-prices`],
    enabled: open,
  });

  const updateItemMutation = useMutation({
    mutationFn: async (updates: Partial<StockItem>) => {
      const response = await apiRequest("PATCH", `/api/stock-items/${stockItemId}`, updates);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/stock-items/${stockItemId}`] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.list.path] });
      queryClient.invalidateQueries({ queryKey: [API.stockItems.light.path] });
      setIsEditingDetails(false);
      toast({
        title: "Stock Item Updated",
        description: "Stock item details updated successfully",
      });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Update Failed",
        description: error.message || "Failed to update stock item",
        variant: "destructive",
      });
    },
  });

  const updateTransactionMutation = useMutation({
    mutationFn: async ({ id, type, updates }: { id: number; type: string; updates: TransactionUpdates }) => {
      const endpoint = type === "transfer" ? `/api/stock-transfer-items/${id}` : `/api/stock-adjustment-items/${id}`;
      const response = await apiRequest("PATCH", endpoint, updates);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/stock-items/${stockItemId}/voucher-history`] });
      setEditingTransaction(null);
      toast({
        title: "Transaction Updated",
        description: "Transaction updated successfully",
      });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Update Failed",
        description: error.message || "Failed to update transaction",
        variant: "destructive",
      });
    },
  });

  const createAliasMutation = useMutation({
    mutationFn: async (aliasData: { aliasCode: string; description?: string }) => {
      const response = await apiRequest("POST", `/api/stock-items/${stockItemId}/code-aliases`, aliasData);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/stock-items/${stockItemId}/code-aliases`] });
      setNewAliasCode("");
      setNewAliasDescription("");
      toast({
        title: "Alias Created",
        description: "Code alias created successfully",
      });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Creation Failed",
        description: error.message || "Failed to create code alias",
        variant: "destructive",
      });
    },
  });

  const deleteAliasMutation = useMutation({
    mutationFn: async (aliasId: number) => {
      await apiRequest("DELETE", `/api/stock-item-code-aliases/${aliasId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/stock-items/${stockItemId}/code-aliases`] });
      toast({
        title: "Alias Deleted",
        description: "Code alias deleted successfully",
      });
    },
    onError: (error: Error) => {
      if (error._handledGlobally) return;
      toast({
        title: "Deletion Failed",
        description: error.message || "Failed to delete code alias",
        variant: "destructive",
      });
    },
  });
  return {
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
  };
}
