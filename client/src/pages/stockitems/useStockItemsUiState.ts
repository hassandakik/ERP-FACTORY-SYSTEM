// Extracted from ./useStockItemsPageState.ts
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useToast } from "@/hooks/use-toast";
import type { PagedStockItemsResponse } from "./types";
import { PAGE_SIZE } from "./utils";
import { useStockItemsFilters } from "./useStockItemsFilters";
import { API } from "@/lib/api/endpoints";

export function useStockItemsUiState() {
  const { selectedCompany } = useCompany();
  const { data: myErpPages } = useQuery<{ hiddenErpCostFields?: string[] }>({
    ...erpPageAccessQueryOptions(selectedCompany?.id, true),
  });
  const hideStockRates = (myErpPages?.hiddenErpCostFields ?? []).includes("stock_rates");

  // Filters persist per company for the session and reset pagination on every
  // change; the debounce lives inside the hook.
  const {
    filters: { searchTerm, selectedGroupFilter, selectedGradeFilter, selectedCategoryFilter, headerFilterQuery },
    page: currentPage,
    setPage: setCurrentPage,
    resetFilters,
    hasActiveFilters,
    setSearchTerm,
    setSelectedGroupFilter,
    setSelectedGradeFilter,
    setSelectedCategoryFilter,
    debouncedSearch,
    setHeaderFilterQuery,
  } = useStockItemsFilters(selectedCompany?.id);

  const [selectedStockItemId, setSelectedStockItemId] = useState<number | null>(null);
  const [selectedStockItemName, setSelectedStockItemName] = useState("");
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editStockItemId, setEditStockItemId] = useState<number | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [exportingStockItems, setExportingStockItems] = useState(false);
  const [assignCategoryDialogOpen, setAssignCategoryDialogOpen] = useState(false);
  const [pendingCategoryId, setPendingCategoryId] = useState("");

  const [adjustDialogOpen, setAdjustDialogOpen] = useState(false);
  const [adjustStockItemId, setAdjustStockItemId] = useState("");
  const [adjustLocationId, setAdjustLocationId] = useState("");
  const [adjustQuantity, setAdjustQuantity] = useState("");
  const [adjustType, setAdjustType] = useState<"add" | "subtract">("add");

  const [manageGradesOpen, setManageGradesOpen] = useState(false);
  const [newGradeName, setNewGradeName] = useState("");
  const [editingGradeId, setEditingGradeId] = useState<number | null>(null);
  const [editingGradeName, setEditingGradeName] = useState("");

  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");

  const { toast } = useToast();
  const { formatAmount } = useCurrencyContext();

  const pagedQueryKey = [
    API.stockItems.list.path,
    {
      page: currentPage,
      pageSize: PAGE_SIZE,
      companyId: selectedCompany?.id,
      search: debouncedSearch,
      headerFilterQuery,
      stockGroupId: selectedGroupFilter,
      gradeId: selectedGradeFilter,
      categoryId: selectedCategoryFilter,
    },
  ];

  const {
    data: pagedData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<PagedStockItemsResponse>({
    queryKey: pagedQueryKey,
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(currentPage), pageSize: String(PAGE_SIZE) });
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      if (selectedGroupFilter !== null) params.set("stockGroupId", String(selectedGroupFilter));
      if (selectedGradeFilter !== null) params.set("gradeId", String(selectedGradeFilter));
      if (selectedCategoryFilter !== null) params.set("categoryId", String(selectedCategoryFilter));
      if (headerFilterQuery) params.set("headerFilters", headerFilterQuery);
      const res = await fetch(`/api/stock-items?${params}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch stock items");
      return res.json();
    },
  });
  return {
    selectedCompany,
    headerFilterQuery,
    myErpPages,
    hideStockRates,
    searchTerm,
    selectedGroupFilter,
    selectedGradeFilter,
    selectedCategoryFilter,
    currentPage,
    setCurrentPage,
    resetFilters,
    hasActiveFilters,
    setSearchTerm,
    setSelectedGroupFilter,
    setSelectedGradeFilter,
    setSelectedCategoryFilter,
    debouncedSearch,
    setHeaderFilterQuery,
    selectedStockItemId,
    setSelectedStockItemId,
    selectedStockItemName,
    setSelectedStockItemName,
    detailsDialogOpen,
    setDetailsDialogOpen,
    editDialogOpen,
    setEditDialogOpen,
    editStockItemId,
    setEditStockItemId,
    createDialogOpen,
    setCreateDialogOpen,
    selectedIds,
    setSelectedIds,
    deleteDialogOpen,
    setDeleteDialogOpen,
    importDialogOpen,
    setImportDialogOpen,
    exportingStockItems,
    setExportingStockItems,
    assignCategoryDialogOpen,
    setAssignCategoryDialogOpen,
    pendingCategoryId,
    setPendingCategoryId,
    adjustDialogOpen,
    setAdjustDialogOpen,
    adjustStockItemId,
    setAdjustStockItemId,
    adjustLocationId,
    setAdjustLocationId,
    adjustQuantity,
    setAdjustQuantity,
    adjustType,
    setAdjustType,
    manageGradesOpen,
    setManageGradesOpen,
    newGradeName,
    setNewGradeName,
    editingGradeId,
    setEditingGradeId,
    editingGradeName,
    setEditingGradeName,
    manageCategoriesOpen,
    setManageCategoriesOpen,
    newCategoryName,
    setNewCategoryName,
    editingCategoryId,
    setEditingCategoryId,
    editingCategoryName,
    setEditingCategoryName,
    toast,
    formatAmount,
    pagedData,
    isLoading,
    isError,
    error,
    refetch,
  };
}
