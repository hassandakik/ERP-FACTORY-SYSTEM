// Extracted from ./useStockItemDetailsDialog.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import type { Location as LocationType } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import { refreshGroups } from "@/lib/refreshGroups";

interface LocationPrice {
  id: number;
  locationId: number;
  locationName: string;
  sellingPrice: string;
}

export function useStockItemDetailsEditState(
  stockItemId: StockItemDetailsDialogProps["stockItemId"],
  open: StockItemDetailsDialogProps["open"]
) {
  const { t } = useModuleTranslation(stockItemsCatalog);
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
      const res = await apiRequest("GET", "/api/stock-grades?includeInactive=true");
      return res.json();
    },
    enabled: open,
  });

  const { data: stockCategories = [] } = useQuery<StockCategory[]>({
    queryKey: ["/api/stock-categories", { includeInactive: true }],
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/stock-categories?includeInactive=true");
      return res.json();
    },
    enabled: open,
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

  const updateItemMutation = useSaveAction({
    mutationFn: async (updates: Partial<StockItem>) => {
      const response = await apiRequest("PATCH", `/api/stock-items/${stockItemId}`, updates);
      return response.json();
    },
    invalidate: [[`/api/stock-items/${stockItemId}`], ...refreshGroups.stockItems],
    success: {
      title: t("stock-items.stockItemUpdated"),
      description: t("stock-items.stockItemDetailsUpdated"),
    },
    onSaved: () => setIsEditingDetails(false),
    errorTitle: t("stock-items.updateFailed"),
    errorFallback: t("stock-items.failedToUpdateStock"),
  });

  const createAliasMutation = useSaveAction({
    mutationFn: async (aliasData: { aliasCode: string; description?: string }) => {
      const response = await apiRequest("POST", `/api/stock-items/${stockItemId}/code-aliases`, aliasData);
      return response.json();
    },
    invalidate: [[`/api/stock-items/${stockItemId}/code-aliases`]],
    success: {
      title: t("stock-items.aliasCreated"),
      description: t("stock-items.codeAliasCreatedSuccessfully"),
    },
    onSaved: () => {
      setNewAliasCode("");
      setNewAliasDescription("");
    },
    errorTitle: t("stock-items.creationFailed"),
    errorFallback: t("stock-items.failedToCreateCode"),
  });

  const deleteAliasMutation = useSaveAction({
    mutationFn: async (aliasId: number) => {
      await apiRequest("DELETE", `/api/stock-item-code-aliases/${aliasId}`);
    },
    invalidate: [[`/api/stock-items/${stockItemId}/code-aliases`]],
    success: {
      title: t("stock-items.aliasDeleted"),
      description: t("stock-items.codeAliasDeletedSuccessfully"),
    },
    errorTitle: t("stock-items.deletionFailed"),
    errorFallback: t("stock-items.failedToDeleteCode"),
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
    transactions,
    loadingTransactions,
    codeAliases,
    loadingAliases,
    locations,
    locationPrices,
    loadingLocationPrices,
    updateItemMutation,
    createAliasMutation,
    deleteAliasMutation,
  };
}
