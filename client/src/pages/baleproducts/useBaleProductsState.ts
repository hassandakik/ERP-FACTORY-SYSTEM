// Extracted from ./useBaleProductsModel.tsx to keep that module under the source-size cap.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import { productMatchesSearch } from "@shared/factoryProductSearch";
import { productSourceOptions } from "@shared/factoryProductSource";
import type { FactoryBaleProduct, FactoryCategory } from "@shared/schema";
import type { ImportPreviewRow } from "./types";
import type { AuthMe, FactoryMyAccess } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { apiGet, apiGetFresh, isApiError } from "@/lib/api/request";

import type { FactoryCatalogLanguage } from "@shared/factoryBilingualContract";
import { filterCatalog, type TranslationFilter } from "../bale-products-bilingual/BaleProductsBilingualHelpers";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";

type CatalogView = { language: FactoryCatalogLanguage; search: string; translationFilter: TranslationFilter };

async function fetchLanguageCatalog<T>(
  path: string,
  language: FactoryCatalogLanguage,
  signal: AbortSignal
): Promise<T[]> {
  const scope = captureCompanyReadSnapshot();
  const data = await apiGetFresh(path, "Could not load catalog", { query: { lang: language }, signal });
  assertCompanyReadSnapshot(scope);
  if (!Array.isArray(data)) throw new Error("Invalid catalog response");
  return data as T[];
}

type FactorySettingsFlags = { hideAvgCost?: boolean; hideSellingPrice?: boolean };
const AVG_RATE_COST_FIELDS = ["inventory_avg_rate", "inventory_total_value", "hide_export_cost_price"] as const;
const SELLING_PRICE_COST_FIELDS = [
  "inventory_sell_price",
  "inventory_sell_value",
  "hide_export_selling_price",
] as const;

/**
 * Which bale-product cost columns this user may see in this company: nothing
 * until the factory grant for the same company is loaded, then the per-user
 * hidden cost fields, the all-costs switch and the factory settings.
 */
function useBaleProductCostVisibility(companyId: number | undefined) {
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, companyId),
    enabled: Boolean(companyId),
  });
  const { data: factorySettingsData } = useQuery<FactorySettingsFlags>({
    queryKey: companyQueryKey(API.factory.settings.path, companyId),
    enabled: Boolean(companyId),
    queryFn: () =>
      apiGet<FactorySettingsFlags>(API.factory.settings.path).catch((error) => {
        if (isApiError(error)) return {};
        throw error;
      }),
  });
  const accessReady = Boolean(companyId && myAccess?.companyId === companyId && myAccess?.hasFactoryAccess === true);
  const hiddenFields = accessReady ? (myAccess?.hiddenCostFields ?? []) : [];
  const withheld = !accessReady || myAccess?.hideAllCosts === true;
  const hides = (fields: readonly string[]) => fields.some((field) => hiddenFields.includes(field));
  const hideAvgRate = withheld || hides(AVG_RATE_COST_FIELDS) || Boolean(factorySettingsData?.hideAvgCost);
  const hideSellingPriceBP =
    withheld || hides(SELLING_PRICE_COST_FIELDS) || Boolean(factorySettingsData?.hideSellingPrice);
  return { accessReady, hideAvgRate, hideSellingPriceBP };
}

export function useBaleProductsState(catalogView?: CatalogView) {
  const { selectedCompany } = useCompany();
  const { colors: designColors } = useLabelDesignColors();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const [pendingAdminAuth, setPendingAdminAuth] = useState<{ username: string; password: string } | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreviewRow[]>([]);
  const [importError, setImportError] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [condensedView] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [showCategories, setShowCategories] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Set<number>>(new Set());
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategory, setEditingCategory] = useState<{ id: number; name: string } | null>(null);
  const [editingProduct, setEditingProduct] = useState<FactoryBaleProduct | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    articleCode: "",
    weightPerBaleKg: "",
    categoryId: "",
    source: "",
    description: "",
    grade: "",
    productionPrice: "",
    sellingPrice: "",
    labelDesignColor: "",
  });
  const [pendingDelete, setPendingDelete] = useState<(() => void) | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showHidden, setShowHidden] = useState(false);
  const [showZeroPrice, setShowZeroPrice] = useState(false);
  const [showNoColor, setShowNoColor] = useState(false);
  const [filterCategoryId, setFilterCategoryId] = useState<number | null>(null);
  const [filterWeight, setFilterWeight] = useState<string | null>(null);
  const [filterSource, setFilterSource] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);

  useEffect(() => {
    if (editingProduct) {
      setEditForm({
        name: editingProduct.name || "",
        articleCode: editingProduct.articleCode || "",
        weightPerBaleKg: editingProduct.weightPerBaleKg ? String(editingProduct.weightPerBaleKg) : "",
        categoryId: editingProduct.categoryId ? String(editingProduct.categoryId) : "",
        source: editingProduct.source ?? "",
        description: editingProduct.description || "",
        grade: "",
        productionPrice:
          editingProduct.productionPrice && parseFloat(editingProduct.productionPrice) > 0
            ? String(parseFloat(editingProduct.productionPrice))
            : "",
        sellingPrice:
          editingProduct.sellingPrice && parseFloat(editingProduct.sellingPrice) > 0
            ? String(parseFloat(editingProduct.sellingPrice))
            : "",
        labelDesignColor: editingProduct.labelDesignColor || "",
      });
    }
  }, [editingProduct]);

  const { data: currentUser } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const isAdmin = ["Admin", "Owner", "Developer"].includes(currentUser?.currentRole ?? currentUser?.role ?? "");

  const { accessReady, hideAvgRate, hideSellingPriceBP } = useBaleProductCostVisibility(selectedCompany?.id);

  const { data: products, isLoading } = useQuery<FactoryBaleProduct[]>({
    queryKey: companyQueryKey(
      API.factory.baleProducts.path,
      selectedCompany?.id,
      ...(catalogView ? [catalogView.language, selectedCompany?.role] : [])
    ),
    ...(catalogView
      ? {
          queryFn: ({ signal }: { signal: AbortSignal }) =>
            fetchLanguageCatalog<FactoryBaleProduct>(API.factory.baleProducts.path, catalogView.language, signal),
        }
      : {}),
    enabled: Boolean(selectedCompany?.id),
  });

  const { data: categories } = useQuery<FactoryCategory[]>({
    queryKey: companyQueryKey(
      API.factory.categories.path,
      selectedCompany?.id,
      ...(catalogView ? [catalogView.language, selectedCompany?.role] : [])
    ),
    ...(catalogView
      ? {
          queryFn: ({ signal }: { signal: AbortSignal }) =>
            fetchLanguageCatalog<FactoryCategory>(API.factory.categories.path, catalogView.language, signal),
        }
      : {}),
    enabled: Boolean(selectedCompany?.id),
  });

  const scopedProducts = accessReady ? products : undefined;
  const visibleCatalog =
    catalogView && scopedProducts
      ? filterCatalog(scopedProducts, catalogView.search, catalogView.translationFilter)
      : scopedProducts;
  const sources = productSourceOptions(scopedProducts ?? []);
  const categoryMap = new Map<number, string>();
  categories?.forEach((c) => categoryMap.set(c.id, c.name));

  const allActiveProducts = visibleCatalog?.filter((p) => p.active !== false);
  const noColorCount = allActiveProducts?.filter((p) => !p.labelDesignColor).length ?? 0;
  const distinctWeights = Array.from(
    new Set((allActiveProducts ?? []).map((p) => p.weightPerBaleKg).filter(Boolean) as string[])
  ).sort((a, b) => parseFloat(a) - parseFloat(b));
  const activeProducts = allActiveProducts
    ?.filter((p) => hideSellingPriceBP || !showZeroPrice || parseFloat(p.sellingPrice || "0") === 0)
    ?.filter((p) => !showNoColor || !p.labelDesignColor)
    ?.filter((p) => filterCategoryId === null || p.categoryId === filterCategoryId)
    ?.filter((p) => filterSource === null || (p.source?.trim().toLowerCase() ?? "") === filterSource)
    ?.filter((p) => filterWeight === null || String(p.weightPerBaleKg) === filterWeight)
    ?.filter((p) => productMatchesSearch(p, searchQuery));
  const hiddenProducts = visibleCatalog?.filter((p) => p.active === false);

  const toggleSelectId = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (list: FactoryBaleProduct[]) => {
    const ids = list.map((p) => p.id);
    const allSelected = ids.every((id) => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });
    }
  };

  const selectedActiveIds = Array.from(selectedIds).filter((id) => activeProducts?.some((p) => p.id === id));
  const selectedHiddenIds = Array.from(selectedIds).filter((id) => hiddenProducts?.some((p) => p.id === id));

  const createCategoryMutation = useMutation({
    mutationFn: async (name: string) => {
      const response = await modeApiRequest("POST", API.factory.categories.path, { name });
      return response.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.categories.path] });
      setNewCategoryName("");
      toast({ title: "Category created" });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: async ({ id, name }: { id: number; name: string }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("PATCH", `/api/factory/categories/${id}`, { name });
      return response.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.categories.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.baleProducts.path] });
      setEditingCategory(null);
      toast({ title: "Category updated" });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("DELETE", `/api/factory/categories/${id}`);
      return response.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.categories.path] });
      toast({ title: "Category deleted" });
    },
    onError: (error: Error) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    },
  });
  return {
    activeProducts,
    adminAuthOpen,
    categories,
    categoryMap,
    condensedView,
    createCategoryMutation,
    createDialogOpen,
    deleteCategoryMutation,
    designColors,
    distinctWeights,
    editForm,
    editingCategory,
    editingProduct,
    expandedCategories,
    expandedGroups,
    fileInputRef,
    filterCategoryId,
    filterSource,
    sources,
    filterWeight,
    hiddenProducts,
    hideAvgRate,
    hideSellingPriceBP,
    importDialogOpen,
    importError,
    importFile,
    importPreview,
    isAdmin,
    isLoading,
    modeApiRequest,
    newCategoryName,
    noColorCount,
    pendingAdminAuth,
    pendingDelete,
    products: scopedProducts,
    recordChanges,
    searchQuery,
    selectedActiveIds,
    selectedHiddenIds,
    selectedIds,
    setAdminAuthOpen,
    setCreateDialogOpen,
    setEditForm,
    setEditingCategory,
    setEditingProduct,
    setExpandedCategories,
    setExpandedGroups,
    setFilterCategoryId,
    setFilterSource,
    setFilterWeight,
    setImportDialogOpen,
    setImportError,
    setImportFile,
    setImportPreview,
    setNewCategoryName,
    setPendingAdminAuth,
    setPendingDelete,
    setSearchQuery,
    setSelectedIds,
    setShowCategories,
    setShowHidden,
    setShowNoColor,
    setShowZeroPrice,
    showCategories,
    showHidden,
    showNoColor,
    showZeroPrice,
    toast,
    toggleSelectAll,
    toggleSelectId,
    updateCategoryMutation,
  };
}
